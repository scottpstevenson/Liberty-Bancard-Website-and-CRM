import { Bot, Ellipsis, HelpCircle, Mail, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The header's less-used tools, each with its name. The tools open outside this menu, so closing it never closes them. */
export function HeaderUtilities({ onAskAi, onCompose, onHelp }: { onAskAi?: () => void; onCompose?: () => void; onHelp?: () => void }) {
  const { theme, setTheme } = useTheme();
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-11 w-11" aria-label="More actions" title="More actions" data-testid="button-header-more"><Ellipsis className="h-5 w-5" aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      {/* On a phone the header has no room for its own Ask AI button. */}
      {onAskAi && <DropdownMenuItem className="min-h-11 gap-3 md:hidden" onSelect={onAskAi} data-testid="button-ask-ai-menu"><Bot className="h-4 w-4" aria-hidden="true" />Ask AI</DropdownMenuItem>}
      {onCompose && <DropdownMenuItem className="min-h-11 gap-3" onSelect={onCompose} data-testid="button-compose-email"><Mail className="h-4 w-4" aria-hidden="true" />Write an email</DropdownMenuItem>}
      {onHelp && <DropdownMenuItem className="min-h-11 gap-3" onSelect={onHelp} data-testid="button-tour-help"><HelpCircle className="h-4 w-4" aria-hidden="true" />Guides and tour</DropdownMenuItem>}
      <DropdownMenuItem className="min-h-11 gap-3" onSelect={() => setTheme(dark ? "light" : "dark")} data-testid="button-theme-toggle">{dark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}{dark ? "Light colors" : "Dark colors"}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
