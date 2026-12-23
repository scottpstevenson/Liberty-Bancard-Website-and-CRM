import {Link} from 'wouter';
/** Authenticated portal chrome has no public sign-in choices. */
export function SignedInPartnerHeader(){return <header className="border-b bg-background px-4 py-3"><div className="mx-auto flex max-w-6xl items-center gap-4"><Link href="/partner-portal" className="inline-flex min-h-11 items-center"><img src="/logo-blue.png" width={154} height={32} alt="Liberty Bancard"/></Link><span className="font-semibold text-sm">Partner workspace</span></div></header>}
