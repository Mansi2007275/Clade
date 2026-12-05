// Runs `step` until it reports there is nothing left to do (returns false),
// at most `max` times. The first error stops the loop and propagates.
export async function repeatUntilDone(step: () => Promise<boolean>, max = 20): Promise<number> {
  let done = 0;
  while (done < max && await step()) done += 1;
  return done;
}
