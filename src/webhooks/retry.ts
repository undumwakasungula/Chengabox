export async function retryWithBackoff(
  deliverAttempt: () => Promise<boolean>,
  retryDelaysMs: number[] = [2000, 5000]
): Promise<void> {
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    if (await deliverAttempt()) {
      return;
    }

    const delay = retryDelaysMs[attempt];
    if (delay !== undefined) {
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }
}
