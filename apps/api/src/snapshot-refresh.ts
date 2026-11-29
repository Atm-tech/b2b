/** A refresh clears dirty markers before its async reads finish. Readers must
 * wait for the in-flight refresh too, even when no markers remain. */
export async function waitForSnapshotRefresh(
  state:{dirty:()=>boolean;current:()=>Promise<void>|null;start:()=>Promise<void>}
){
  while(state.current()||state.dirty()){
    await (state.current()||state.start());
  }
}
