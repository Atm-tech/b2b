/** A refresh clears dirty markers before its async reads finish. Readers must
 * wait for the in-flight refresh too, even when no markers remain. */
export async function waitForSnapshotRefresh(
  state:{dirty:()=>boolean;current:()=>Promise<void>|null;start:()=>Promise<void>}
){
  // A completed refresh is safe to serve. Allow one catch-up pass for writes
  // during loading, but never starve readers when writes continue indefinitely.
  for(let pass=0;pass<2&&(state.current()||state.dirty());pass++){
    await (state.current()||state.start());
  }
}
