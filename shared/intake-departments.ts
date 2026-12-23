// Queue assignment is a view of the original submission. It never changes email recipients.
export const departments={
 sales:{title:"Merchant Sales",kinds:["forms"]},
 service:{title:"Support",kinds:["forms"]},
 marketing:{title:"Marketing",kinds:["forms"]},
 analysis:{title:"Statements",kinds:["forms"]},
 operations:{title:"Merchant Operations",kinds:["merchants"]},
 partners:{title:"Partnerships",kinds:["applications","introductions","referrals","merchant_referrals","forms"]},
 review:{title:"Other requests",kinds:["forms"]},
} as const;
export type Department=keyof typeof departments;
export const departmentKeys=Object.keys(departments) as Department[];
export const formDepartmentSql=`CASE
 WHEN source_type IN ('support_form','support_request','equipment_order','equipment_inquiry') THEN 'service'
 WHEN source_type IN ('testimonial_submit','newsletter_signup') THEN 'marketing'
 WHEN source_type IN ('partner_portal','partner_form') THEN 'partners'
 WHEN source_type IN ('free_analysis','statement_upload','merchant_statement_upload') THEN 'analysis'
 WHEN source_type IN ('general_inquiry','estimate_form','get_started_form','integration_request','callback_form','appointment_booked','quiz','meta_lead','meta_lead_form') THEN 'sales'
 ELSE 'review' END`;

/** The CRM queue never changes the sole authorized staff email recipient. */
export function departmentForSource(kind:string,sourceType?:string):Department {
 if(kind==='merchant_application'||kind==='merchants') return 'operations';
 if(['application','applications','introduction','introductions','referral','referrals','merchant_referral','merchant_referrals'].includes(kind)) return 'partners';
 if(['support_form','support_request','equipment_order','equipment_inquiry'].includes(sourceType??'')) return 'service';
 if(['testimonial_submit','newsletter_signup'].includes(sourceType??'')) return 'marketing';
 if(['partner_portal','partner_form'].includes(sourceType??'')) return 'partners';
 if(['free_analysis','statement_upload','merchant_statement_upload'].includes(sourceType??'')) return 'analysis';
 if(['general_inquiry','estimate_form','get_started_form','integration_request','callback_form','appointment_booked','quiz','meta_lead','meta_lead_form'].includes(sourceType??'')) return 'sales';
 return 'review';
}
