import { Button, Callout, Card, HTMLTable, Icon, NonIdealState, OverlayToaster, Spinner, Tag } from "@blueprintjs/core";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, listFiltered, runAction } from "../api.ts";
import { formatDateTime, formatParams, sortQueue, targetTypeOf, toProposalRow, type ProposalRow } from "./proposalModel.ts";
import "./proposals-queue.css";

/** Who the buttons act as. Sent as `x-caller-identity`; the server records it as the reviewer and as the audit actor. */
const REVIEWER = "kyungmin-koo";

type Decision = "approve" | "reject";
const PAST_TENSE: Record<Decision, string> = { approve: "approved", reject: "rejected" };

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    const details = err.details.map((d) => d.message).join("; ");
    return details ? `${err.message} (${details})` : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export function ProposalsQueue() {
  const [rows, setRows] = useState<ProposalRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  /** proposal id -> the decision being sent right now */
  const [busy, setBusy] = useState<Record<string, Decision>>({});
  /** proposal id -> why its last decision failed; the row stays pending */
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const toaster = useRef<OverlayToaster>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await listFiltered("proposal", { status: "pending" });
      setRows(sortQueue(data.map(toProposalRow)));
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(row: ProposalRow, decision: Decision) {
    setBusy((b) => ({ ...b, [row.id]: decision }));
    setRowErrors(({ [row.id]: _cleared, ...rest }) => rest);
    try {
      await runAction("proposal", row.id, decision, {}, { "x-caller-identity": REVIEWER });
    } catch (err) {
      // The decision did not go through: the proposal is still pending, so the row stays as it was and shows why.
      setRowErrors((e) => ({ ...e, [row.id]: errorText(err) }));
      return;
    } finally {
      setBusy(({ [row.id]: _done, ...rest }) => rest);
    }
    // Decided: it is no longer pending. Drop it right away, then re-read the queue from the server.
    setRows((current) => current && current.filter((r) => r.id !== row.id));
    void toaster.current?.show({ message: `${row.id} ${PAST_TENSE[decision]} by ${REVIEWER}`, intent: decision === "approve" ? "success" : "none", timeout: 4000 });
    await load();
  }

  return (
    <div className="pq-root">
      <header className="pq-header">
        <div className="pq-tile">
          <Icon icon="inbox" size={24} />
        </div>
        <div className="pq-heading">
          <div className="pq-title">Proposals Queue</div>
          <div className="pq-subtitle">Pending proposals · acting as {REVIEWER}</div>
        </div>
        <Button icon="refresh" text="Refresh" loading={refreshing && rows !== null} onClick={() => void load()} />
      </header>

      <div className="pq-body">
        {rows === null ? (
          loadError ? (
            <NonIdealState
              icon="error"
              title="Could not load proposals"
              description={loadError}
              action={<Button text="Try again" onClick={() => void load()} />}
            />
          ) : (
            <Spinner className="pq-spinner" />
          )
        ) : (
          <Card className="pq-card" elevation={0}>
            {loadError && (
              <Callout intent="danger" icon="error" title="Could not refresh the queue" className="pq-callout">
                {loadError}
              </Callout>
            )}
            {rows.length === 0 ? (
              <NonIdealState icon="tick-circle" title="No pending proposals" description="Everything has been reviewed." />
            ) : (
              <HTMLTable className="pq-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Target</th>
                    <th>Proposed by</th>
                    <th>Proposed at</th>
                    <th>Rationale</th>
                    <th>Parameters</th>
                    <th>Status</th>
                    <th aria-label="Decision" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const pending = busy[r.id];
                    const error = rowErrors[r.id];
                    return (
                      <Fragment key={r.id}>
                        <tr className={error ? "pq-has-error" : undefined}>
                          <td>
                            <code>{r.type}</code>
                            <div className="pq-muted">{r.id}</div>
                          </td>
                          <td>
                            {r.targetId} <span className="pq-muted">{targetTypeOf(r.type)}</span>
                          </td>
                          <td>{r.proposedBy}</td>
                          <td className="pq-nowrap">{formatDateTime(r.proposedAt)}</td>
                          <td className="pq-rationale">{r.rationale}</td>
                          <td>
                            <dl className="pq-params">
                              {formatParams(r.params).map((p) => (
                                <Fragment key={p.label}>
                                  <dt>{p.label}</dt>
                                  <dd>{p.value}</dd>
                                </Fragment>
                              ))}
                            </dl>
                          </td>
                          <td>
                            <Tag minimal intent="warning">
                              {r.status}
                            </Tag>
                          </td>
                          <td className="pq-actions">
                            <Button
                              small
                              intent="success"
                              icon="tick"
                              text="Approve"
                              loading={pending === "approve"}
                              disabled={pending !== undefined}
                              onClick={() => void decide(r, "approve")}
                            />
                            <Button
                              small
                              intent="danger"
                              icon="cross"
                              text="Reject"
                              loading={pending === "reject"}
                              disabled={pending !== undefined}
                              onClick={() => void decide(r, "reject")}
                            />
                          </td>
                        </tr>
                        {error && (
                          <tr className="pq-error-row">
                            <td colSpan={8}>
                              <Callout intent="danger" icon="error" title={`${r.id} is still pending`} compact>
                                {error}
                              </Callout>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </HTMLTable>
            )}
          </Card>
        )}
      </div>
      <OverlayToaster ref={toaster} position="top" />
    </div>
  );
}
