const alternate = "@cf/black-forest-labs/flux-1-schnell";
export function imageCandidates(configs, requestedModel) {
  const preferred = [], normal = [], backups = [];
  for (const config of configs) {
    if (requestedModel && (config.model === requestedModel || (config.provider === "freellmapi" && requestedModel.startsWith("@cf/")))) preferred.push({...config, model:requestedModel});
    normal.push(config);
    if (config.provider === "freellmapi") backups.push({...config, model:alternate});
  }
  const seen = new Set();
  return [...preferred,...normal,...backups].filter(c => {const key=JSON.stringify([c.provider,c.baseUrl,c.model,c.id]); if(seen.has(key))return false;seen.add(key);return true;});
}
