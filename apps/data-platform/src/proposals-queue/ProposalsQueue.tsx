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
  /** The two open lanes: escalated (a verifier handed it to a human) and pending (not yet looked at). */
  const [lanes, setLanes] = useState<{ escalated: ProposalRow[]; pending: ProposalRow[] } | null>(null);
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
      const [escalated, pending] = await Promise.all([
        listFiltered("proposal", { status: "escalated" }),
        listFiltered("proposal", { status: "pending" }),
      ]);
      setLanes({ escalated: sortQueue(escalated.map(toProposalRow)), pending: sortQueue(pending.map(toProposalRow)) });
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
    setLanes((current) =>
      current && { escalated: current.escalated.filter((r) => r.id !== row.id), pending: current.pending.filter((r) => r.id !== row.id) },
    );
    void toaster.current?.show({ message: `${row.id} ${PAST_TENSE[decision]} by ${REVIEWER}`, intent: decision === "approve" ? "success" : "none", timeout: 4000 });
    await load();
  }

  function renderLane(title: string, hint: string, intent: "danger" | "warning", rows: ProposalRow[]) {
    const escalated = title === "Escalated";
    return (
      <section className="pq-lane" key={title}>
        <div className="pq-lane-head">
          <Tag intent={intent} round>
            {rows.length}
          </Tag>
          <span className="pq-lane-title">{title}</span>
          <span className="pq-muted">{hint}</span>
        </div>
        <Card className="pq-card" elevation={0}>
          <HTMLTable className="pq-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Target</th>
                <th>Proposed by</th>
                <th>Proposed at</th>
                <th>Rationale</th>
                <th>Parameters</th>
                <th>{escalated ? "Escalation" : "Status"}</th>
                <th aria-label="Decision" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const sending = busy[r.id];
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
                      <td className="pq-rationale">
                        <Tag minimal intent={intent}>
                          {r.status}
                        </Tag>
                        {escalated && (
                          <div className="pq-escalation">
                            {r.reviewedBy && <div className="pq-muted">by {r.reviewedBy}</div>}
                            {r.decisionNote}
                          </div>
                        )}
                      </td>
                      <td className="pq-actions">
                        <Button
                          small
                          intent="success"
                          icon="tick"
                          text="Approve"
                          loading={sending === "approve"}
                          disabled={sending !== undefined}
                          onClick={() => void decide(r, "approve")}
                        />
                        <Button
                          small
                          intent="danger"
                          icon="cross"
                          text="Reject"
                          loading={sending === "reject"}
                          disabled={sending !== undefined}
                          onClick={() => void decide(r, "reject")}
                        />
                      </td>
                    </tr>
                    {error && (
                      <tr className="pq-error-row">
                        <td colSpan={8}>
                          <Callout intent="danger" icon="error" title={`${r.id} is still ${r.status}`} compact>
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
        </Card>
      </section>
    );
  }

  return (
    <div className="pq-root">
      <header className="pq-header">
        <div className="pq-tile">
          <Icon icon="inbox" size={24} />
        </div>
        <div className="pq-heading">
          <div className="pq-title">Proposals Queue</div>
          <div className="pq-subtitle">Escalated and pending proposals · acting as {REVIEWER}</div>
        </div>
        <Button icon="refresh" text="Refresh" loading={refreshing && lanes !== null} onClick={() => void load()} />
      </header>

      <div className="pq-body">
        {lanes === null ? (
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
          <>
            {loadError && (
              <Callout intent="danger" icon="error" title="Could not refresh the queue" className="pq-callout">
                {loadError}
              </Callout>
            )}
            {lanes.escalated.length === 0 && lanes.pending.length === 0 && (
              <Card className="pq-card" elevation={0}>
                <NonIdealState icon="tick-circle" title="No open proposals" description="Everything has been reviewed." />
              </Card>
            )}
            {lanes.escalated.length > 0 && (
              renderLane("Escalated", "A verifier handed these to you. Approve or reject them here.", "danger", lanes.escalated)
            )}
            {lanes.pending.length > 0 && renderLane("Pending", "Not yet reviewed.", "warning", lanes.pending)}
          </>
        )}
      </div>
      <OverlayToaster ref={toaster} position="top" />
    </div>
  );
}
