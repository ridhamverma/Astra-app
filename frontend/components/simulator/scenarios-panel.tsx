"use client";

import {
  WorkspacePageHeader,
  WorkspaceSkeleton,
  WorkspaceTable,
} from "./workspace-shell";
import { measuredChange } from "@/lib/workspace-presentation";
import { Input } from "@/components/ui/input";
import { AiAnalysis } from "./ai-analysis";
import { ThroughputComparison } from "./metric-charts";
import { useEffect, useState } from "react";
import { ApiRequestError } from "@/services/api";
import {
  scenariosApi,
  type Scenario,
  type ScenarioComparison,
} from "@/services/scenarios";
import type { SimulationModel } from "@/types/simulation";

function value(number: number | null, unit: string, signed = false) {
  if (number === null) return "—";
  return `${signed && number > 0 ? "+" : ""}${number.toFixed(2)} ${unit}`;
}

export function ScenariosPanel({
  projectId,
  model,
  activeId,
  revision,
  busy,
  setBusy,
  onLoad,
  onOpenBuilder,
  onReturnToProject,
  onRenamed,
}: {
  projectId?: string;
  model: SimulationModel;
  activeId: string | null;
  revision: number;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onLoad: (scenario: Scenario) => void;
  onOpenBuilder: () => void;
  onReturnToProject: () => void;
  onRenamed: (scenario: Scenario) => void;
}) {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [name, setName] = useState("");
  const [runningId, setRunningId] = useState<string | null>(null);
  const [baselineId, setBaselineId] = useState("");
  const [candidateId, setCandidateId] = useState("");
  const [comparison, setComparison] = useState<ScenarioComparison | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    // External project changes start a fresh database read.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    scenariosApi
      .list(projectId)
      .then((items) => {
        if (!active) return;
        setScenarios(items);
        setComparison(null);
        setBaselineId((id) =>
          items.some((item) => item.id === id) ? id : (items[0]?.id ?? ""),
        );
        setCandidateId((id) =>
          items.some((item) => item.id === id) ? id : (items[1]?.id ?? ""),
        );
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, revision, retry]);

  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (cause) {
      setError(
        cause instanceof ApiRequestError && cause.issues.length > 0
          ? `${cause.message}: ${cause.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ")}`
          : cause instanceof Error
            ? cause.message
            : "Could not update scenarios.",
      );
    } finally {
      setBusy(false);
    }
  }

  function upsert(scenario: Scenario) {
    setScenarios((items) =>
      items.some((item) => item.id === scenario.id)
        ? items.map((item) => (item.id === scenario.id ? scenario : item))
        : [...items, scenario],
    );
    setComparison(null);
    if (!baselineId) setBaselineId(scenario.id);
  }

  const baseline = scenarios.find((item) => item.id === baselineId),
    candidate = scenarios.find((item) => item.id === candidateId);
  const compareReason =
    !baseline || !candidate
      ? "Choose a baseline and a scenario."
      : baselineId === candidateId
        ? "Choose two different snapshots."
        : !baseline.latest_run || !candidate.latest_run
          ? "Use Run scenario on each model to measure both."
          : baseline.latest_run.model_version !== baseline.model_version ||
              candidate.latest_run.model_version !== candidate.model_version
            ? "One model changed. Run it again before comparing."
            : baseline.latest_run.duration !== candidate.latest_run.duration ||
                baseline.latest_run.seed !== candidate.latest_run.seed
              ? "Match the duration and random seed in Simulation settings, then run both models again."
              : "";
  const throughput = comparison?.metrics.find(metric => metric.key === "throughput");
  function runScenario(scenario: Scenario) {
    void action(async () => {
      setRunningId(scenario.id);
      try {
        const result = await scenariosApi.run(scenario.id);
        upsert({ ...scenario, latest_run: result });
        setNotice(`${scenario.name} is ready to compare.`);
      } finally {
        setRunningId(null);
      }
    });
  }
  return (
    <section className="astra-scenarios" aria-label="Scenarios and comparison">
      <WorkspacePageHeader
        title="Scenarios"
        description="Test a change against your current setup with two measured runs."
      />
      {!projectId ? (
        <div className="astra-snapshots-panel glass">
          <h2>Save your project to start</h2>
          <p>Scenarios keep separate versions of a saved model so you can test changes safely.</p>
          <button type="button" className="astra-button-secondary" onClick={onOpenBuilder}>Open Builder</button>
        </div>
      ) : (
        <>
          <section
            className="astra-snapshots-panel glass"
            aria-label="Snapshots"
          >
            <div className="astra-scenario-guide">
              <h2>Set up a comparison</h2>
              <ol>
                <li><strong>Save a baseline.</strong> Start with your current model.</li>
                <li><strong>Duplicate and edit.</strong> Change a resource, time, or routing rule.</li>
                <li><strong>Run both.</strong> Keep the duration and seed the same.</li>
              </ol>
              {activeId && <button type="button" className="astra-button-secondary" disabled={busy} onClick={onReturnToProject}>Return to project</button>}
            </div>
            <form className="astra-scenario-create" onSubmit={event => {
              event.preventDefault();
              const title = name.trim() || (!scenarios.length ? "Baseline" : "");
              if (busy || loading || !title) return;
              void action(async () => {
                const scenario = await scenariosApi.create(projectId, title, model);
                upsert(scenario);
                if (baselineId && !candidateId) setCandidateId(scenario.id);
                setName("");
                setNotice(`Created ${scenario.name} from the current model.`);
              });
            }}>
              <label>
                Scenario name
                <Input
                  disabled={busy}
                  aria-label="Scenario name"
                  maxLength={200}
                  value={name}
                  placeholder={scenarios.length ? "e.g. One more clinician" : "Baseline"}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <button type="submit" className="astra-button-primary"
                disabled={busy || loading || (!!scenarios.length && !name.trim())}>
                {scenarios.length ? "Save current model as scenario" : "Save baseline"}
              </button>
            </form>
            {error && (
              <p className="astra-notice astra-notice-error" role="alert">
                {error}{" "}
                <button
                  className="astra-ghost-button"
                  onClick={() => setRetry((value) => value + 1)}
                  disabled={busy}
                >
                  Retry
                </button>
              </p>
            )}
            {notice && (
              <p className="astra-notice" role="status">
                {notice}
              </p>
            )}
            {loading && <WorkspaceSkeleton label="Loading snapshots" />}
            <div className="astra-scenario-grid">
              {scenarios.map((scenario) => (
                <article
                  className={`astra-scenario-card ${activeId === scenario.id ? "astra-scenario-active" : ""}`}
                  key={scenario.id}
                >
                  <h3>
                    {scenario.name}
                    {baselineId === scenario.id && <span>Baseline</span>}
                    {activeId === scenario.id && <span>Open in Builder</span>}
                  </h3>
                  <p>
                    {scenario.model.simulation.duration} min · seed{" "}
                    {scenario.model.simulation.seed} · v{scenario.model_version}
                  </p>
                  <p className="astra-scenario-resources">
                    {scenario.model.nodes
                      .filter((node) => node.type === "process")
                      .map(
                        (node) =>
                          `${node.name}: ${node.config.resource_count} ${node.config.resource_count === 1 ? "resource" : "resources"}`,
                      )
                      .join(" · ")}
                  </p>
                  <p>
                    <span
                      className={`workspace-chip ${scenario.latest_run?.model_version === scenario.model_version ? "is-success" : ""}`}
                    >
                      {scenario.latest_run?.model_version ===
                      scenario.model_version
                        ? "Ready to compare"
                        : scenario.latest_run
                          ? "Edited since last run"
                          : "Ready to run"}
                    </span>
                  </p>
                  {scenario.latest_run?.model_version === scenario.model_version && <p>
                    {scenario.latest_run.summary.total_completed} completed · {scenario.latest_run.summary.throughput.toFixed(1)} per hour
                  </p>}
                  <div className="astra-scenario-actions">
                    <button
                      disabled={busy}
                      onClick={() => onLoad(scenario)}
                    >
                      Edit in Builder
                    </button>
                    <button className="astra-button-primary" disabled={busy} onClick={() => runScenario(scenario)}>
                      {runningId === scenario.id ? "Running…" : "Run scenario"}
                    </button>
                    <details className="astra-scenario-more">
                      <summary aria-label={`More actions for ${scenario.name}`}>More</summary>
                      <div>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void action(async () => {
                          const copy = await scenariosApi.duplicate(
                            scenario.id,
                            `${scenario.name.slice(0, 195)} copy`,
                          );
                          upsert(copy);
                          setCandidateId(copy.id);
                          setNotice(`Created ${copy.name}. Choose Edit in Builder to make a change.`);
                        })
                      }
                    >
                      Duplicate
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setRenameId(scenario.id);
                        setRenameName(scenario.name);
                      }}
                    >
                      Rename
                    </button>
                    <button
                      disabled={busy || activeId === scenario.id}
                      title={activeId === scenario.id ? "Return to the project before deleting this scenario." : undefined}
                      onClick={() => setDeleteId(scenario.id)}
                    >
                      Delete
                    </button>
                    </div>
                    </details>
                  </div>
                  {renameId === scenario.id && (
                    <form
                      className="astra-scenario-inline"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void action(async () => {
                          const renamed = await scenariosApi.update(
                            scenario.id,
                            { name: renameName.trim() },
                          );
                          upsert(renamed);
                          onRenamed(renamed);
                          setRenameId(null);
                        });
                      }}
                    >
                      <Input
                        disabled={busy}
                        aria-label="New scenario name"
                        value={renameName}
                        maxLength={200}
                        onChange={(event) => setRenameName(event.target.value)}
                      />
                      <button
                        disabled={busy || !renameName.trim()}
                        type="submit"
                      >
                        Save name
                      </button>
                      <button type="button" onClick={() => setRenameId(null)}>
                        Cancel
                      </button>
                    </form>
                  )}
                  {deleteId === scenario.id && (
                    <div className="astra-scenario-inline">
                      <p>Delete this scenario? Its run history will remain.</p>
                      <button
                        disabled={busy || activeId === scenario.id}
                        onClick={() =>
                          void action(async () => {
                            await scenariosApi.delete(scenario.id);
                            setScenarios((items) =>
                              items.filter((item) => item.id !== scenario.id),
                            );
                            if (baselineId === scenario.id) setBaselineId("");
                            if (candidateId === scenario.id) setCandidateId("");
                            setComparison(null);
                            setDeleteId(null);
                          })
                        }
                      >
                        Confirm delete
                      </button>
                      <button onClick={() => setDeleteId(null)}>Cancel</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
            {!loading && scenarios.length === 0 && (
              <p className="astra-sidebar-help">
                Your current Builder model will become the baseline.
              </p>
            )}
          </section>
          <section className="astra-comparison glass">
            <h2>Compare results</h2>
            {scenarios.length < 2 ? <p>Save a second scenario to unlock the comparison.</p> : <>
            <div className="astra-comparison-controls">
              <label>
                Baseline
                <select
                  disabled={busy}
                  aria-label="Comparison baseline"
                  value={baselineId}
                  onChange={(event) => {
                    setBaselineId(event.target.value);
                    setComparison(null);
                  }}
                >
                  <option value="">Select baseline</option>
                  {scenarios.map((scenario) => (
                    <option key={scenario.id} value={scenario.id}>
                      {scenario.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Scenario
                <select
                  disabled={busy}
                  aria-label="Comparison scenario"
                  value={candidateId}
                  onChange={(event) => {
                    setCandidateId(event.target.value);
                    setComparison(null);
                  }}
                >
                  <option value="">Select scenario</option>
                  {scenarios.map((scenario) => (
                    <option key={scenario.id} value={scenario.id}>
                      {scenario.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="astra-button-primary"
                disabled={busy || loading || Boolean(compareReason)}
                title={compareReason || "Compare measured results"}
                aria-describedby={
                  compareReason ? "scenario-compare-reason" : undefined
                }
                onClick={() =>
                  void action(async () => {
                    setComparison(null);
                    setComparison(
                      await scenariosApi.compare(
                        projectId,
                        baselineId,
                        candidateId,
                      ),
                    );
                  })
                }
              >
                Compare
              </button>
            </div>
            {compareReason && (
              <p id="scenario-compare-reason" className="astra-sidebar-help">
                {compareReason}
              </p>
            )}
            {comparison && (
              <>
                <p className="astra-comparison-fair">
                  Same duration: {comparison.duration} min · Same seed:{" "}
                  {comparison.seed}
                </p>
                {throughput?.baseline != null && throughput.scenario != null && (
                  <section className="astra-scenario-throughput" aria-label="Throughput chart">
                    <h3>Completions per hour</h3>
                    <ThroughputComparison baseline={throughput.baseline} candidate={throughput.scenario} />
                  </section>
                )}
                <WorkspaceTable label="Measured snapshot comparison">
                  <thead>
                    <tr>
                      <th scope="col">Metric</th>
                      <th scope="col" className="numeric">{comparison.baseline.name}</th>
                      <th scope="col" className="numeric">{comparison.scenario.name}</th>
                      <th scope="col" className="numeric">Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.metrics.map((metric) => (
                      <tr key={metric.key} role="row">
                        <th scope="row">{metric.label}</th>
                        <td className="numeric">
                          <span className="astra-comparison-cell-label" aria-hidden="true">{comparison.baseline.name}</span>
                          {value(metric.baseline, metric.unit)}
                        </td>
                        <td className="numeric">
                          <span className="astra-comparison-cell-label" aria-hidden="true">{comparison.scenario.name}</span>
                          {value(metric.scenario, metric.unit)}
                        </td>
                        <td
                          className={`numeric ${
                            measuredChange(
                              metric.key,
                              metric.absolute_difference,
                            ).className
                          }`}
                        >
                          <span>
                            {
                              measuredChange(
                                metric.key,
                                metric.absolute_difference,
                              ).direction
                            }{" "}
                            {value(
                              metric.absolute_difference,
                              metric.unit === "%" ? "pp" : metric.unit,
                              true,
                            )}{" "}
                            ·{" "}
                            {
                              measuredChange(
                                metric.key,
                                metric.absolute_difference,
                              ).label
                            }
                          </span>
                          <small className="workspace-change-relative">
                            {value(metric.percentage_difference, "%", true)}{" "}
                            relative
                          </small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </WorkspaceTable>
                <p>
                  — means unavailable or an undefined percentage from a zero
                  baseline. pp means percentage points. Results represent one
                  seeded simulation per snapshot.
                </p>
                {comparison.scenario.latest_run &&
                  comparison.baseline.latest_run && (
                    <AiAnalysis
                      key={`${comparison.scenario.latest_run.id}:${comparison.baseline.latest_run.id}`}
                      runId={comparison.scenario.latest_run.id}
                      version={comparison.scenario.model_version}
                      baselineRunId={comparison.baseline.latest_run.id}
                    />
                  )}
              </>
            )}
            </>}
          </section>
        </>
      )}
    </section>
  );
}
