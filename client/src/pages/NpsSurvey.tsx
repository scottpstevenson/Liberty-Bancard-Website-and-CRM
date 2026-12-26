import { useState } from "react";
import { SEO } from "@/components/SEO";
import { useParams } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, Loader2, Star } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

interface SurveyData {
  status: string;
  dayTrigger: number;
  token?: string;
}

interface SubmitResult {
  status: string;
  score: number;
  isPromoter: boolean;
  isDetractor: boolean;
}

const REVIEW_URLS = {
  // The old link pointed at another company's listing. This opens Liberty's own listing until the owner supplies its direct review link.
  google: "https://www.google.com/search?q=Liberty+Bancard+reviews",
  trustpilot: "https://www.trustpilot.com/review/libertybancard.com",
};

export default function NpsSurvey() {
  const { token } = useParams<{ token: string }>();
  const [selectedScore, setSelectedScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);

  const { data: survey, isLoading, isError } = useQuery<SurveyData>({
    queryKey: ["/api/nps", token],
    queryFn: async () => {
      const res = await fetch(`/api/nps/${token}`);
      if (!res.ok) throw new Error("Survey not found");
      return res.json();
    },
    enabled: !!token,
  });

  const submitMutation = useMutation({
    mutationFn: async ({ score, comment }: { score: number; comment: string }) => {
      const res = await fetch(`/api/nps/${token}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score, comment }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Submission failed");
      }
      return res.json() as Promise<SubmitResult>;
    },
    onSuccess: (data) => {
      setResult(data);
      setSubmitted(true);
    },
  });

  const trackClick = async (platform: "google" | "trustpilot") => {
    try {
      await fetch(`/api/review-requests/0/track-click`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });
    } catch {}
    window.open(REVIEW_URLS[platform], "_blank");
  };

  const getScoreLabel = (score: number) => {
    if (score >= 9) return "Excellent";
    if (score >= 7) return "Good";
    if (score >= 5) return "Fair";
    return "Poor";
  };

  const getScoreColor = (score: number, selected: boolean) => {
    if (!selected) return "border-border bg-background hover:bg-muted";
    if (score >= 9) return "border-green-700 bg-green-700 text-white";
    if (score >= 7) return "border-blue-700 bg-blue-700 text-white";
    if (score >= 5) return "border-amber-700 bg-amber-700 text-white";
    return "border-red-700 bg-red-700 text-white";
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError || !survey) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20 px-4">
        <Card className="border-border max-w-md w-full">
          <CardContent className="pt-8 pb-8 text-center space-y-2">
            <h1 className="text-lg font-semibold">Survey not found</h1>
            <p className="text-sm text-muted-foreground">This link has expired or was copied incompletely.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (survey.status === "already_submitted") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20 px-4">
        <Card className="border-border max-w-md w-full">
          <CardContent className="pt-10 pb-10 text-center space-y-4">
            <CheckCircle className="w-14 h-14 text-green-500 mx-auto" />
            <h1 className="text-lg font-semibold">You already answered this survey</h1>
            <p className="text-sm text-muted-foreground">Thank you. Your answer is saved.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submitted && result) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20 px-4">
        <Card className="border-border max-w-lg w-full">
          <CardContent className="pt-10 pb-10 text-center space-y-6">
            <CheckCircle className="w-14 h-14 text-green-500 mx-auto" />
            <div>
              <h1 className="text-xl font-bold">Thank you for your feedback!</h1>
              <p className="text-sm text-muted-foreground mt-1">Your answer is saved.</p>
            </div>
            {result.isPromoter && (
              <div className="space-y-4">
                <p className="text-sm font-medium text-muted-foreground">Would you share your experience in a public review?</p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <Button
                    onClick={() => trackClick("google")}
                    className="bg-blue-600 hover:bg-blue-700 text-white"
                    data-testid="button-google-review"
                  >
                    Leave a Google review
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => trackClick("trustpilot")}
                    data-testid="button-trustpilot-review"
                  >
                    Review on Trustpilot
                  </Button>
                </div>
              </div>
            )}
            {result.isDetractor && (
              <p className="text-sm text-muted-foreground">
                We are sorry we did not do better. Someone from our team will contact you.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/20 px-4 py-10">
      <SEO title="Customer survey" description="Share your Liberty Bancard experience in 30 seconds. Your feedback helps us improve service for every merchant." path={`/nps/${token || ""}`} noindex />
      <Card className="border-border max-w-2xl w-full" data-testid="nps-survey-card">
        <CardHeader className="text-center pb-2">
          <div className="flex justify-center mb-3">
            <img src="/logo.svg" alt="Liberty Bancard" className="h-8" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          </div>
          <h1 className="text-xl font-semibold leading-none tracking-tight" data-testid="nps-title">How are we doing?</h1>
          <p className="text-sm text-muted-foreground mt-1">
            One question, and a comment if you have one.
          </p>
        </CardHeader>
        <CardContent className="space-y-8 pt-4">
          <div className="space-y-4">
            <p id="nps-question" className="text-base font-medium text-center">
              How likely are you to recommend Liberty Bancard to another business owner?
            </p>
            <p className="text-center text-sm text-muted-foreground">0 is not likely, 10 is extremely likely</p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-11 sm:gap-1.5" role="group" aria-labelledby="nps-question" data-testid="nps-score-grid">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => (
                <button
                  type="button"
                  aria-pressed={selectedScore === score}
                  key={score}
                  onClick={() => setSelectedScore(score)}
                  className={`h-11 rounded-md border-2 text-sm font-semibold transition-all ${getScoreColor(score, selectedScore === score)}`}
                  data-testid={`nps-score-${score}`}
                >
                  {score}
                </button>
              ))}
            </div>
            {selectedScore !== null && (
              <div className="text-center">
                <Badge variant="secondary" className="text-sm">
                  <Star className="w-3 h-3 mr-1 inline" />
                  {getScoreLabel(selectedScore)}
                </Badge>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="nps-comment" className="text-sm font-medium">
              Any comments? <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <Textarea
              id="nps-comment"
              className="text-base"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What went well, or what we should fix"
              rows={3}
              data-testid="nps-comment"
            />
          </div>

          <Button
            onClick={() => {
              if (selectedScore !== null) {
                submitMutation.mutate({ score: selectedScore, comment });
              }
            }}
            disabled={selectedScore === null || submitMutation.isPending}
            className="min-h-11 w-full"
            data-testid="nps-submit-button"
          >
            {submitMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {submitMutation.isPending ? "Sending…" : "Send answer"}
          </Button>

          {submitMutation.isError && (
            <p role="alert" className="text-center text-sm text-destructive" data-testid="nps-submit-error">Your answer was not sent. Try again.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
