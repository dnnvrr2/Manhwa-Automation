/** A completed download may only apply the newest explicit choice to its original snapshot. */
export class MusicChoice {
  private serial = 0;
  private choice?: { token:number; projectId:string; revision:number; jobId?:string };
  select(projectId:string,revision:number) { const token=++this.serial;this.choice={token,projectId,revision};return token; }
  track(token:number,jobId:string) { if(this.choice?.token===token)this.choice.jobId=jobId; }
  has(jobId:string) { return this.choice?.jobId===jobId; }
  take(jobId:string,projectId:string,revision:number,disabled:boolean) {
    const choice=this.choice;
    if(!choice||choice.jobId!==jobId)return false;
    this.choice=undefined;
    return !disabled&&choice.projectId===projectId&&choice.revision===revision;
  }
  cancel(jobId:string) { if(this.choice?.jobId===jobId)this.choice=undefined; }
  clear() { this.choice=undefined; }
}
