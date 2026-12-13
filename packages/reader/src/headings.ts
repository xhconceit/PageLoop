export function numberedHeading(text: string) {
  return (
    /^\d+(?:\.\d+)+\s+\S/.test(text) ||
    /^第[零〇一二三四五六七八九十百千万两\d]+[章节篇部](?:$|[\s：:])/.test(text)
  );
}
