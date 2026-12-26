import { useState } from "react";
import { Copy, ExternalLink, Mail } from "lucide-react";
import { EmailComposer } from "@/components/EmailComposer";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { DisclosureRow } from "@/components/crm/DisclosureRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { contentMap } from "@/pages/AssetPage";

type File = { path: string; label: string };
const packets: File[] = Object.entries(contentMap).filter(([, page]) => page.type === "packet").map(([path, page]) => ({ path, label: page.title }));
const GROUPS: Array<{ name: string; files: File[] }> = [
  ...(contentMap["/assets"].categories ?? []).map(category => ({ name: category.name, files: category.items.map(item => ({ path: item.href, label: item.label })) })),
  { name: "Packets", files: packets },
];

/** The sales pages a rep shares with a merchant, read here without leaving the CRM. The merchant opens the public address. */
export default function Collateral() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState<File | null>(null);
  const words = search.trim().toLowerCase();
  const shown = GROUPS.map(group => ({ ...group, files: group.files.filter(file => !words || [group.name, file.label, contentMap[file.path]?.title, contentMap[file.path]?.description].join(" ").toLowerCase().includes(words)) })).filter(group => group.files.length);
  const address = (file: File) => window.location.origin + file.path;

  async function copy(file: File) {
    try {
      await navigator.clipboard.writeText(address(file));
      toast({ title: "Link copied" });
    } catch {
      toast({ title: "The link was not copied", description: address(file), variant: "destructive" });
    }
  }
  return (
    <CrmPage className="space-y-5" data-testid="page-collateral">
      <CrmPageHeader title="Collateral" description="Pages to share with merchants. Open one to read it, copy its link or email it." />
      <label className="block max-w-md text-sm font-medium">Search
        <Input type="search" className="mt-1 min-h-11 font-normal" value={search} onChange={event => setSearch(event.target.value)} placeholder="Topic, industry or terminal" data-testid="input-collateral-search" /></label>
      {shown.length === 0 && <div className="space-y-3 py-6 text-sm"><p>Nothing matches “{search.trim()}”.</p><Button variant="outline" className="min-h-11" onClick={() => setSearch("")}>Show everything</Button></div>}
      {shown.map(group => (
        <section key={group.name} aria-labelledby={`collateral-${group.name}`} className="space-y-2">
          <h2 id={`collateral-${group.name}`} className="text-base font-semibold">{group.name}</h2>
          <ul className="divide-y rounded-lg border bg-card px-4">{group.files.map(file => {
            const page = contentMap[file.path];
            return <DisclosureRow key={file.path} title={file.label} meta={page?.subtitle} testId={`collateral-${file.path.split("/").slice(2).join("-")}`}>
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-11" onClick={() => setSending(file)} data-testid="button-collateral-send"><Mail className="mr-2 h-4 w-4" aria-hidden="true" />Email it</Button>
                <Button variant="outline" className="min-h-11" onClick={() => void copy(file)} data-testid="button-collateral-copy"><Copy className="mr-2 h-4 w-4" aria-hidden="true" />Copy link</Button>
                <Button asChild variant="ghost" className="min-h-11"><a href={file.path} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />Open the public page<span className="sr-only"> (opens in a new tab)</span></a></Button>
              </div>
              {page && <article aria-label={`Preview of ${file.label}`} className="grid gap-4 rounded-md border bg-background p-4 md:grid-cols-[minmax(0,1fr)_14rem]">
                <div className="min-w-0 max-w-prose space-y-2">
                  <h3 className="text-base font-semibold">{page.title}</h3>
                  <p className="leading-relaxed">{page.description}</p>
                  {page.bullets.length > 0 && <ul className="list-disc space-y-1 pl-5">{page.bullets.map(bullet => <li key={bullet}>{bullet}</li>)}</ul>}
                  {page.links && <ul className="list-disc space-y-1 pl-5">{page.links.map(link => <li key={link.href}><span className="font-medium">{link.label}.</span> {link.description}</li>)}</ul>}
                </div>
                {page.images?.[0] && <img src={page.images[0].src} alt={page.images[0].alt} loading="lazy" className="w-full rounded-md object-contain md:max-h-48" />}
              </article>}
            </DisclosureRow>;
          })}</ul>
        </section>
      ))}
      {sending && <EmailComposer open onClose={() => setSending(null)} initialDraft={{ subject: contentMap[sending.path]?.title ?? sending.label, body: `Hi,\n\nHere is the page I mentioned, ${sending.label}:\n${address(sending)}\n\nLet me know what questions you have.` }} />}
    </CrmPage>
  );
}
