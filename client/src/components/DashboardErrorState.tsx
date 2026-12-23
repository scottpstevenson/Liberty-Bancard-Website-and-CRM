import {TechnicalDetails} from "@/components/crm/TechnicalDetails";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

interface DashboardErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  details?: string;
}

export default function DashboardErrorState({
  title = "Failed to load data",
  message = "Something went wrong while loading this page. Please try again.",
  onRetry,
  details,
}: DashboardErrorStateProps) {
  const raw=/Unexpected (?:end|token)|JSON(?:\.parse| input)|TRANSPORT[ _]OUTCOME[ _]UNKNOWN|^\d{3}:|ECONN|SQLSTATE|TypeError|Failed to fetch/i.test(message);
  const readable=raw?"We couldn’t load this information. Please try again.":message;
  return (
    <Alert variant="destructive" data-testid="dashboard-error-state" className="my-4">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle data-testid="text-error-title">{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span data-testid="text-error-message">{readable}</span>
        {(details||raw)&&<TechnicalDetails text={details??message} testId="error-details"/>}
        {onRetry && (
          <Button
            onClick={onRetry}
            variant="outline"
            size="sm"
            className="gap-2 w-fit"
            data-testid="button-retry"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
