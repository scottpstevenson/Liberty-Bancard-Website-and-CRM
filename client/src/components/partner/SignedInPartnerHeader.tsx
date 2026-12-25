import {Link} from 'wouter';
import logoBlue from '@/assets/logo-blue.png';
import logoWhite from '@/assets/logo-white-420.png';
/** Authenticated portal chrome has no public sign-in choices. */
export function SignedInPartnerHeader(){return <header className="border-b bg-background px-4 py-3"><div className="mx-auto flex max-w-6xl items-center gap-4"><Link href="/partner-portal" className="inline-flex min-h-11 items-center"><img src={logoBlue} width={154} height={32} alt="Liberty Bancard" className="dark:hidden"/><img src={logoWhite} width={154} height={32} alt="Liberty Bancard" className="hidden dark:block"/></Link><span className="font-semibold text-sm">Partner workspace</span></div></header>}
