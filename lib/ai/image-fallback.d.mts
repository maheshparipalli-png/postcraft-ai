export function imageCandidates<T extends {provider:string; model:string; baseUrl:string|null; id?:string}>(configs:T[], requestedModel?:string):T[];
