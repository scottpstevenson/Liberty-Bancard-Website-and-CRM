import {Link} from 'wouter';
import { Button } from '@/components/ui/button';
import logoBlue from '@/assets/logo-blue.png';
import logoWhite from '@/assets/logo-white-420.png';
/** The portal's own header: Liberty's look for everyone, with the organization's name or logo beside it. No public sign-in choices. */
export function SignedInPartnerHeader({ org, onSignOut }: { org?: { name: string; logoUrl: string | null } | null; onSignOut?: () => void }) {
  return (
    <header className="border-b bg-background px-4 py-3">
      <div className="mx-auto flex max-w-5xl items-center gap-4">
        <Link href="/partner-portal" className="inline-flex min-h-11 shrink-0 items-center">
          <img src={logoBlue} width={154} height={32} alt="Liberty Bancard" className="w-28 sm:w-[154px] dark:hidden" /><img src={logoWhite} width={154} height={32} alt="Liberty Bancard" className="hidden w-28 sm:w-[154px] dark:block" />
        </Link>
        <span className="hidden text-sm font-semibold sm:block">Partner portal</span>
        <span className="ml-auto flex min-w-0 items-center gap-3">
          {org && (org.logoUrl ? <img src={org.logoUrl} alt={org.name} className="max-h-8 max-w-28 object-contain" /> : <span className="truncate text-sm text-muted-foreground">{org.name}</span>)}
          {onSignOut && <Button variant="outline" className="min-h-11 shrink-0" onClick={onSignOut} data-testid="button-logout">Sign out</Button>}
        </span>
      </div>
    </header>
  );
}
