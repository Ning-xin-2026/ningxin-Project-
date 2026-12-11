"""把前端静态资源嵌入 Worker；服务端凭据由运行环境提供。"""
import base64,json,mimetypes
from pathlib import Path
root=Path(__file__).resolve().parents[1]
public=root/'dist'
assets={}
for p in sorted(public.rglob('*')):
    rel=p.relative_to(public)
    if p.is_file() and rel.parts[0] not in ('server','.openai'):
        assets['/'+rel.as_posix()]=[mimetypes.guess_type(p.name)[0] or 'application/octet-stream',base64.b64encode(p.read_bytes()).decode()]
target=public/'server/index.js'
target.parent.mkdir(exist_ok=True)
# 服务端与前端使用同一套编号和默认名称。
extras=(public/'js/catalog-seed.js').read_text(encoding="utf-8")+'\n'+(root/'worker/catalog.mjs').read_text(encoding="utf-8")+'\n'+(root/'worker/excel.mjs').read_text(encoding="utf-8")+'\n'+(root/'worker/archive.mjs').read_text(encoding="utf-8")+'\n'+(root/'worker/rounds.mjs').read_text(encoding="utf-8")+'\n'
target.write_text(extras+'const assets='+json.dumps(assets,separators=(',',':'))+';\n'+(root/'worker/service.mjs').read_text(encoding="utf-8"),encoding='utf-8')
