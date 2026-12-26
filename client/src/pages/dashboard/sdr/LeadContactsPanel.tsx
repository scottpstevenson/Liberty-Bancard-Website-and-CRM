import { formatPhone, plural } from "@shared/crm-format";
import { ReadProblem } from "@/components/crm/ReadAge";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Loader2, Users, Mail, Phone, Search, Building2, Contact } from "lucide-react";
import { useState } from "react";

interface MerchantContactRow {
  contactId: number;
  merchantId: number | null;
  businessName: string;
  source: string | null;
  contactName: string | null;
  title: string | null;
  email: string | null;
  mobile: string | null;
  directPhone: string | null;
  primaryContactFlag: boolean | null;
  roleGuess: string | null;
  bestContactChannel: string | null;
  createdAt: string | null;
}

export function LeadContactsPanel() {
  const [search, setSearch] = useState("");

  const { data, isLoading, isError, error, refetch } = useQuery<MerchantContactRow[]>({
    queryKey: ["/api/sdr/merchant-contacts"],
  });

  const contacts = data || [];

  const filtered = contacts.filter((c) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.businessName?.toLowerCase().includes(q) ||
      c.contactName?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.title?.toLowerCase().includes(q)
    );
  });

  const grouped: Record<string, MerchantContactRow[]> = {};
  for (const c of filtered) {
    const key = `${c.merchantId}-${c.businessName}`;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(c);
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }
  if (isError) return <ReadProblem error={error} subject="People found" onRetry={() => void refetch()} testId="sdr-people-problem" />;

  return (
    <div className="space-y-4" data-testid="panel-lead-contacts">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Business, name or email"
            aria-label="Search people found"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="input-contacts-search"
          />
        </div>
        <span className="text-sm text-muted-foreground" data-testid="text-contacts-count">
          {plural(filtered.length, "person", "people")} at {plural(Object.keys(grouped).length, "business", "businesses")}
        </span>
      </div>

      {Object.keys(grouped).length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground" data-testid="text-no-contacts">
            <Contact className="w-8 h-8 mx-auto mb-2 opacity-50" />
            <div className="font-medium">{search ? "Nobody matches your search" : "No people found yet"}</div>
            <div className="text-xs mt-1">{search ? "Try a different name, business or email." : "People appear here after a lookup finds them."}</div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {Object.entries(grouped).map(([key, rows]) => {
            const first = rows[0];
            const isApollo = first.source?.toLowerCase().includes("apollo");
            return (
              <Card key={key} data-testid={`card-merchant-contacts-${first.merchantId}`}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-muted-foreground" />
                      <span data-testid={`text-business-name-${first.merchantId}`}>{first.businessName}</span>
                    </CardTitle>
                    <div className="flex items-center gap-2">
                      {isApollo && (
                        <Badge variant="secondary" className="text-xs" data-testid={`badge-apollo-${first.merchantId}`}>
                          Apollo
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-xs">
                        {plural(rows.length, "person", "people")}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="space-y-3">
                    {rows.map((contact) => (
                      <div
                        key={contact.contactId}
                        className="flex flex-wrap items-start gap-x-6 gap-y-2 p-3 rounded-lg bg-muted/40 border border-border/50"
                        data-testid={`contact-row-${contact.contactId}`}
                      >
                        <div className="flex items-center gap-2 min-w-[140px]">
                          <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                          <div>
                            <div className="text-sm font-medium leading-tight" data-testid={`text-contact-name-${contact.contactId}`}>
                              {contact.contactName || "Name not recorded"}
                            </div>
                            {contact.title && (
                              <div className="text-xs text-muted-foreground" data-testid={`text-contact-title-${contact.contactId}`}>
                                {contact.title}
                              </div>
                            )}
                          </div>
                        </div>

                        {contact.email && (
                          <div className="flex items-center gap-1.5 text-sm min-w-[180px]">
                            <Mail className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <a
                              href={`mailto:${contact.email}`}
                              className="text-primary underline underline-offset-2 truncate"
                              data-testid={`link-contact-email-${contact.contactId}`}
                            >
                              {contact.email}
                            </a>
                          </div>
                        )}

                        {(contact.directPhone || contact.mobile) && (
                          <div className="flex items-center gap-1.5 text-sm">
                            <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span data-testid={`text-contact-phone-${contact.contactId}`}>
                              {formatPhone(contact.directPhone || contact.mobile)}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center gap-1.5 ml-auto">
                          {contact.primaryContactFlag && (
                            <Badge className="text-xs bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200" data-testid={`badge-primary-${contact.contactId}`}>
                              Main contact
                            </Badge>
                          )}
                          {isApollo && (
                            <Badge variant="secondary" className="text-xs" data-testid={`badge-contact-apollo-${contact.contactId}`}>
                              Apollo
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
