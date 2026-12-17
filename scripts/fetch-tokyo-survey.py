"""Download the pinned source tiles for pack-tokyo-survey.mjs (not runtime)."""
import concurrent.futures as cf
import json, subprocess, sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/tokyo-real')
out.mkdir(parents=True,exist_ok=True)
jobs=json.loads((root/'docs/tokyo-survey-sources.json').read_text())
def fetch(job):
    district,url,name,_=job
    path=out/(district+'-'+name)
    if not path.exists():
        subprocess.run(['curl','-fsSL','--retry','2','--max-time','60',url,'-o',str(path)],check=True)
    with path.open('rb') as file:
        assert file.read(4)==b'b3dm',path
with cf.ThreadPoolExecutor(max_workers=12) as pool:
    for result in pool.map(fetch,jobs):pass
(out/'jobs.json').write_text(json.dumps(jobs))
