export const recruitmentStages=["New","Qualified","Application Received","Review","Approved","Declined"] as const;
export type RecruitmentStage=typeof recruitmentStages[number];
export type RecruitmentRow={id:number;name:string;owner:string|null;ownerName?:string|null;companyId:number|null;stage:RecruitmentStage;updatedAt:string;referralGroups?:{orgId:number;orgName:string;merchants:{id:number;name:string|null;stage:string}[];hasMore:boolean}[];moreReferralGroups?:boolean};
export function recruitmentOptions(stage:RecruitmentStage):RecruitmentStage[]{
  const index=recruitmentStages.indexOf(stage);
  return index<0||index>=4?[]:[recruitmentStages[index+1],"Declined"];
}
