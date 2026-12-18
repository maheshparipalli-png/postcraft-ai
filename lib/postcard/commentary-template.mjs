export function commentaryTemplate(commentary) {
  const text = commentary.trim();
  if (!text || text.length > 3000) return null;
  const sentences = text.match(/[^.!?]+(?:[.!?]+|$)/g) || [text];
  const points = [...new Set(sentences.map(s=>s.trim()).filter(s=>s.length > 0 && s.length <= 160))].slice(0,3);
  if (!points.length) return null;
  return {headline:"From the commentary",points,takeaway:"",fallback:true,template:true};
}
