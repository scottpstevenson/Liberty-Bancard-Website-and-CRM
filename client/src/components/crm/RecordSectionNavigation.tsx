import type {ReactNode} from 'react';
import {useIsMobile} from '@/hooks/use-mobile';
export function RecordSectionNavigation({label,children}:{label:string;children:ReactNode}){const mobile=useIsMobile();return mobile?<details className="crm-record-area-menu rounded-lg border bg-card"><summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">{label}</summary><div className="border-t p-2">{children}</div></details>:<section className="crm-record-area-menu rounded-lg border bg-card p-2" aria-label={label}>{children}</section>}
