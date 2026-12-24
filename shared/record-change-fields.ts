/** Deliberately local metadata only. Identity, classifications, delivery and
 * ownership handoffs retain their dedicated authorities. */
export const recordChangeFields={
 company:{retention:{label:'Local CRM master state',options:['archived','active','trashed','restore']}},
 contact:{status:{label:'Status',options:['New','Contacted','Qualified','Won','Lost']},companyName:{label:'Display company name',max:250},notes:{label:'Internal notes',max:10000}},
 deal:{name:{label:'Opportunity name',max:250},notes:{label:'Internal notes',max:10000}},
 location:{streetAddress:{label:'Street address',max:250},city:{label:'City',max:120},state:{label:'State',max:80},postalCode:{label:'Postal code',max:30},retention:{label:'Local CRM master state',options:['archived','active','trashed','restore']}},
 task:{title:{label:'Task title',max:250},description:{label:'Description',max:10000},priority:{label:'Priority',options:['low','normal','high','urgent']}},
 ticket:{subject:{label:'Ticket subject',max:250},description:{label:'Description',max:10000},priority:{label:'Priority',options:['Low','Normal','High','Urgent']}},
 campaign:{name:{label:'Draft campaign name',max:250},description:{label:'Draft description',max:10000},status:{label:'Draft retention',options:['archived','draft']}},
 sequence:{name:{label:'Paused sequence name',max:250},description:{label:'Description',max:10000},retention:{label:'Sequence retention',options:['retired','paused']}},
 document:{category:{label:'Category',options:['Other','Processing Statement','Application','Agreement','KYC','Rate Review Statement','Needs type']},status:{label:'Retention status',options:['archived','pending']}},
} as const;
export type RecordChangeKind=keyof typeof recordChangeFields;
