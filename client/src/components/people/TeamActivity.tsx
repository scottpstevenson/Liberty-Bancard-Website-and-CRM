import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatBusinessDate } from "@shared/crm-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { issueLabel, statusLabel } from "./person";

export interface AgentReadinessRow {
  agentId: number;
  name: string;
  email: string;
  status: string | null;
  territory: string | null;
  ready: boolean;
  reasons: string[];
  assignmentCount: number;
  cr04EligibleCount: number | null;
  overdueTasksCount: number;
  lastActivityAt: string | null;
}

export interface AgentRepMetricRow {
  agentId: number;
  name: string;
  email: string;
  status: string | null;
  callsByOutcome: Record<string, number> | null;
  appointmentsByStatus: Record<string, number> | null;
  taskStats: { completed: number; pending: number; overdue: number } | null;
}

export interface RepMetricsResponse {
  range: string;
  from: string;
  to: string;
  agents: AgentRepMetricRow[];
}

/** Calls, appointments and tasks for everyone, and what each person still needs before they can take leads. */
export function TeamActivity() {
  const [metricsRange, setMetricsRange] = useState<"week" | "month" | "custom">("week");
  const [metricsFrom, setMetricsFrom] = useState("");
  const [metricsTo, setMetricsTo] = useState("");
  const { data: readiness, isError: readinessError, refetch: retryReadiness } = useQuery<AgentReadinessRow[]>({ queryKey: ["/api/agents/readiness"], staleTime: 60_000 });
  const metricsParams = metricsRange === "custom" && metricsFrom && metricsTo
    ? `?range=custom&from=${metricsFrom}&to=${metricsTo}`
    : `?range=${metricsRange}`;

  const { data: repMetrics, isError: repMetricsError, refetch: retryRepMetrics } = useQuery<RepMetricsResponse>({
    queryKey: ["/api/agents/rep-metrics", metricsRange, metricsFrom, metricsTo],
    queryFn: async () => {
      const res = await fetch(`/api/agents/rep-metrics${metricsParams}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load rep metrics");
      return res.json();
    },
    enabled: (metricsRange !== "custom" || !!(metricsFrom && metricsTo)),
    staleTime: 60_000,
  });

  return <div className="space-y-6" data-testid="tab-content-metrics">
    {/* ── Section 1: Call & Appointment Stats ── */}
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Calls and appointments</CardTitle>
            <CardDescription>Calls, appointments and finished tasks for each agent.</CardDescription>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={metricsRange} onValueChange={(v) => setMetricsRange(v as "week" | "month" | "custom")}>
              <SelectTrigger className="min-h-11 w-36" aria-label="Period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="week">This week</SelectItem>
                <SelectItem value="month">This month</SelectItem>
                <SelectItem value="custom">Custom dates</SelectItem>
              </SelectContent>
            </Select>
            {metricsRange === "custom" && (
              <>
                <Input type="date" className="min-h-11 w-40" value={metricsFrom} onChange={e => setMetricsFrom(e.target.value)} aria-label="From date" />
                <Input type="date" className="min-h-11 w-40" value={metricsTo} onChange={e => setMetricsTo(e.target.value)} aria-label="To date" />
              </>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {metricsRange === "custom" && !(metricsFrom && metricsTo) ? <p className="py-4 text-center text-sm text-muted-foreground">Choose both dates.</p> : repMetricsError ? <p role="alert" className="py-4 text-center text-sm">The figures could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryRepMetrics()}>Try again</Button></p> : !repMetrics ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : repMetrics.agents.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">No activity for this period yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rep</TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Calls made</TooltipTrigger><TooltipContent>Outgoing calls logged in this period</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Conversations</TooltipTrigger><TooltipContent>Calls where someone answered</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">No answer</TooltipTrigger><TooltipContent>Voicemail or no answer</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Booked</TooltipTrigger><TooltipContent>Appointments booked for this period</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Held</TooltipTrigger><TooltipContent>Appointments that took place</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Missed</TooltipTrigger><TooltipContent>Appointments cancelled or not attended</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Tasks done</TooltipTrigger><TooltipContent>Tasks completed in the selected period</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                  <TableHead className="text-right">
                    <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Tasks overdue</TooltipTrigger><TooltipContent>Every open task past its due date</TooltipContent></Tooltip></TooltipProvider>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {repMetrics.agents.map(row => {
                  const calls = row.callsByOutcome;
                  const appts = row.appointmentsByStatus;
                  const tasks = row.taskStats;

                  function metricCell(value: number | null | undefined, warn?: boolean) {
                    if (value === null || value === undefined) {
                      return (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-xs text-muted-foreground cursor-default">—</span>
                            </TooltipTrigger>
                            <TooltipContent>This could not be loaded</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      );
                    }
                    return <span className={warn && value > 0 ? "text-orange-600 font-medium" : ""}>{value}</span>;
                  }

                  const totalCalls = calls?._total ?? null;
                  const conversations = calls?.human_conversation ?? (calls === null ? null : 0);
                  const vmNoAnswer = calls?.voicemail_or_no_answer ?? (calls === null ? null : 0);
                  const apptScheduled = appts?.scheduled ?? (appts === null ? null : 0);
                  const apptHeld = appts === null ? null : ((appts["completed"] ?? 0) + (appts["held"] ?? 0));
                  const apptNoShow = appts === null ? null : ((appts["no_show"] ?? 0) + (appts["cancelled"] ?? 0));
                  const tasksDone = tasks?.completed ?? null;
                  const tasksOverdue = tasks?.overdue ?? null;

                  return (
                    <TableRow key={row.agentId} data-testid={`metrics-row-${row.agentId}`}>
                      <TableCell>
                        <div className="font-medium">{row.name}</div>
                        <div className="text-xs text-muted-foreground">{row.email}</div>
                      </TableCell>
                      <TableCell className="text-right">{metricCell(totalCalls)}</TableCell>
                      <TableCell className="text-right">{metricCell(conversations)}</TableCell>
                      <TableCell className="text-right">{metricCell(vmNoAnswer)}</TableCell>
                      <TableCell className="text-right">{metricCell(apptScheduled)}</TableCell>
                      <TableCell className="text-right">{metricCell(apptHeld)}</TableCell>
                      <TableCell className="text-right">{metricCell(apptNoShow)}</TableCell>
                      <TableCell className="text-right">{metricCell(tasksDone)}</TableCell>
                      <TableCell className="text-right">{metricCell(tasksOverdue, true)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>

    {/* ── Section 2: Readiness & Assignment (existing) ── */}
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Setup and workload</CardTitle>
        <CardDescription>What each agent still needs before they can take leads, and what they hold now.</CardDescription>
      </CardHeader>
      <CardContent>
        {readinessError ? <p role="alert" className="py-4 text-center text-sm">The list could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryReadiness()}>Try again</Button></p> : !readiness ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : readiness.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">No agents yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rep</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Setup</TableHead>
                  <TableHead className="text-right">Contacts</TableHead>
                  <TableHead className="text-right">Cleared to call</TableHead>
                  <TableHead className="text-right">Tasks overdue</TableHead>
                  <TableHead>Last call</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {readiness.map(row => (
                  <TableRow key={row.agentId} data-testid={`readiness-row-${row.agentId}`}>
                    <TableCell>
                      <div className="font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">{row.email}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{statusLabel(row.status)}</Badge>
                    </TableCell>
                    <TableCell>
                      {row.ready ? <Badge variant="outline" className="border-green-700 text-green-800 dark:text-green-300" data-testid={`badge-ready-${row.agentId}`}>Ready</Badge>
                        : <span className="text-sm" data-testid={`badge-issues-${row.agentId}`}>{row.reasons.map(issueLabel).join(", ") || "Not ready"}</span>}
                    </TableCell>
                    <TableCell className="text-right font-medium">{row.assignmentCount}</TableCell>
                    <TableCell className="text-right">
                      {row.cr04EligibleCount === null ? (
                        <span className="text-xs text-muted-foreground" title="This could not be loaded">—</span>
                      ) : row.cr04EligibleCount}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.overdueTasksCount > 0 ? (
                        <span className="text-orange-600 font-medium">{row.overdueTasksCount}</span>
                      ) : row.overdueTasksCount}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.lastActivityAt ? formatBusinessDate(row.lastActivityAt) : "No calls logged"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  </div>;
}
