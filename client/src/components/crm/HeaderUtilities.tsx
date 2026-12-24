import type {ReactNode} from 'react';
import {Ellipsis} from 'lucide-react';
/** Persistent tools must outlive the compact header disclosure. */
export function HeaderUtilities({compact,persistent,children}:{compact:boolean;persistent:ReactNode;children:ReactNode}){return <><details className="liberty-utilities" open={!compact}><summary aria-label="More actions" title="More actions"><Ellipsis size={20}/></summary><div className="liberty-utility-items">{children}</div></details>{persistent}</>}
