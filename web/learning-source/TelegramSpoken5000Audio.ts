/* The independent phrase corpus does not use the old 5160-sentence audio API. */
export async function resolveSpoken5000RecordedText(_text: string): Promise<Blob | null> { return null; }
