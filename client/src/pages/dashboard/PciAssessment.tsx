import { CrmDataState, PageHeader } from "@/components/crm/CrmPresentation";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate } from "@shared/crm-format";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { PCI_REQUIREMENTS } from "@shared/pci-requirements";

const PCI_CATEGORIES = Array.from(new Set(PCI_REQUIREMENTS.map((r) => r.category))).map((categoryName) => ({
  name: categoryName,
  items: PCI_REQUIREMENTS.filter((r) => r.category === categoryName).map((r) => ({ id: r.id, label: r.label })),
}));

const ALL_ITEMS = PCI_CATEGORIES.flatMap((c) => c.items);

interface PciAssessmentState {
  checkedRequirementIds: string[];
  updatedAt: string | null;
  updatedBy: string | null;
}

export default function PciAssessment() {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<PciAssessmentState>({
    queryKey: ["/api/admin/pci-assessment"],
  });

  useEffect(() => {
    if (data) {
      setChecked(new Set(data.checkedRequirementIds));
    }
  }, [data]);

  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const latestRequestIdRef = useRef(0);

  const mutation = useMutation({
    mutationFn: async (checkedRequirementIds: string[]) => {
      const res = await apiRequest("PATCH", "/api/admin/pci-assessment", { checkedRequirementIds });
      return res.json();
    },
  });

  const toggle = (id: string) => {
    const next = new Set(checked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChecked(next);
    setSaveError(null);

    const nextIds = Array.from(next);
    const requestId = ++latestRequestIdRef.current;

    // Chain saves serially so rapid consecutive toggles are sent to the
    // server in order, instead of racing and letting an older request's
    // response overwrite a newer one.
    saveQueueRef.current = saveQueueRef.current
      .catch(() => {})
      .then(() => mutation.mutateAsync(nextIds))
      .then((response: PciAssessmentState) => {
        queryClient.setQueryData(["/api/admin/pci-assessment"], response);
        if (requestId === latestRequestIdRef.current) {
          setSaveError(null);
        }
      })
      .catch((err: any) => {
        // Only surface the error / resync if no newer toggle has already
        // superseded this request.
        if (requestId === latestRequestIdRef.current) {
          setSaveError(`Your last change was not saved. ${plainError(err)}`);
          queryClient.invalidateQueries({ queryKey: ["/api/admin/pci-assessment"] });
        }
      });
  };

  const total = ALL_ITEMS.length;
  const completed = checked.size;
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

  const [statusLabel, statusColor] = percentage === 100 ? ["Every item is ticked", "bg-green-700 text-white"]
    : [`${total - completed} left to do`, "bg-muted text-foreground"];

  if (isLoading) {
    return (
      <div className="space-y-4" data-testid="page-pci-assessment">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-4" data-testid="page-pci-assessment">
        <PageHeader title="PCI self-assessment" />
        <CrmDataState state="unavailable" message="The checklist could not be loaded." onRetry={() => void refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="page-pci-assessment">
      <div className="flex flex-wrap items-center gap-3">
        <div data-testid="text-pci-heading"><PageHeader title="PCI self-assessment" /></div>
        <Badge className={statusColor} data-testid="badge-pci-status">
          {statusLabel}
        </Badge>
      </div>

      {saveError && (
        <Alert variant="destructive" data-testid="alert-pci-save-error">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{saveError}</AlertDescription>
        </Alert>
      )}

      <p className="max-w-2xl text-sm text-muted-foreground" data-testid="text-pci-intro">
        PCI is the card industry's security standard for any business that takes card payments. Tick each item Liberty meets today. Every tick saves on its own.
      </p>

      <Card data-testid="card-pci-progress">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground" data-testid="text-pci-score">
              {percentage}% done
            </span>
            <span className="text-sm text-muted-foreground" data-testid="text-pci-completed">
              {completed} of {total} items ticked{data?.updatedAt ? `. Last changed ${formatBusinessDate(data.updatedAt)}` : ""}
            </span>
          </div>
          <Progress label="Self-assessment score" value={percentage} className="h-3" data-testid="progress-pci-score" />
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {PCI_CATEGORIES.map((category) => {
          const catCompleted = category.items.filter((i) => checked.has(i.id)).length;
          return (
            <Card key={category.name} data-testid={`card-pci-category-${category.name.toLowerCase().replace(/\s+/g, "-")}`}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-3">
                <CardTitle className="text-base">
                  {category.name.charAt(0) + category.name.slice(1).toLowerCase()}
                </CardTitle>
                <span className="text-sm text-muted-foreground">
                  {catCompleted} of {category.items.length}
                </span>
              </CardHeader>
              <CardContent className="space-y-1">
                {category.items.map((item) => (
                  <label
                    key={item.id}
                    className="flex min-h-11 cursor-pointer items-center gap-3 py-1"
                    data-testid={`checkbox-pci-${item.id}`}
                  >
                    <Checkbox
                      className="shrink-0"
                      checked={checked.has(item.id)}
                      onCheckedChange={() => toggle(item.id)}
                      data-testid={`input-pci-${item.id}`}
                    />
                    <span className="text-sm">
                      {item.label}
                    </span>
                  </label>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="text-sm text-muted-foreground" data-testid="card-pci-disclaimer">
        <span data-testid="text-pci-disclaimer">This is an internal checklist, not a formal PCI audit. A Qualified Security Assessor gives the official certification.</span>
      </p>
    </div>
  );
}
