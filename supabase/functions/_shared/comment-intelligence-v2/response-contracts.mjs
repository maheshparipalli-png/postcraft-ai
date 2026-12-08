import { QUALITY_DIMENSIONS } from './types.mjs';

const text = {type:'string'};
const strings = {type:'array',items:text};
const score = {type:'number',minimum:0,maximum:10};
const object = (properties,required=Object.keys(properties)) => ({type:'object',properties,required});
const chance = {type:'number',minimum:0,maximum:1};

export const draftingContract = {
  stage:'drafting',
  schema:object({
    analysis:object({postType:text,postTypeConfidence:chance,coreMessage:text,authorIntent:text,emotionalTone:text,keyClaims:strings,supportingDetails:strings,openQuestions:strings},['postType','coreMessage','authorIntent','emotionalTone']),
    drafts:{type:'array',maxItems:3,items:object({opportunity:object({type:text,target:text,contribution:text,rationale:text,confidence:chance},['type','target','contribution']),commentText:text,whyItWorks:text},['opportunity','commentText'])},
    noStrongOpportunity:{type:'boolean'},
  }),
  repairInstruction:'The previous response could not be parsed or validated. Generate a fresh complete JSON object with the exact keys analysis, drafts, noStrongOpportunity; every draft must include opportunity.type, target, contribution, commentText, and whyItWorks. Keep responses short. Do not invent facts.',
};

export function reviewContract(count) {
  return {
    stage:'review',
    schema:object({assessments:{type:'array',minItems:count,maxItems:count,items:object({id:{type:'integer',minimum:1,maximum:count},...Object.fromEntries(QUALITY_DIMENSIONS.map(key=>[key,score])),overall:score,verdict:{type:'string',enum:['keep','revise','reject']},duplicateOf:{type:['integer','null']},reasons:strings},['id',...QUALITY_DIMENSIONS,'verdict'])}}),
    repairInstruction:`The previous response could not be parsed or validated. Generate fresh complete JSON: assessments must contain exactly ${count} rows with unique IDs from 1 to ${count}, all eight numeric quality scores, verdict, duplicateOf and reasons. Independently review every draft; never invent scores or omit a candidate.`,
  };
}
