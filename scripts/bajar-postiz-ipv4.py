# Descarga la imagen oficial de Postiz desde ghcr.io forzando IPv4 y la deja lista para
# `docker load`. Verifica el sha256 de cada pieza contra el manifiesto oficial.
import hashlib, json, os, socket, sys, tarfile, urllib.request

_orig = socket.getaddrinfo
socket.getaddrinfo = lambda h, p, f=0, *a, **k: _orig(h, p, socket.AF_INET, *a, **k)

REPO, TAG = 'gitroomhq/postiz-app', 'v2.25.1'
DIR = os.path.expanduser('~/postiz-imagen')
os.makedirs(DIR, exist_ok=True)

def pedir(url, accept=None):
    h = {'Authorization': f'Bearer {TOKEN}'}
    if accept: h['Accept'] = accept
    return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120)

TOKEN = json.load(urllib.request.urlopen(f'https://ghcr.io/token?scope=repository:{REPO}:pull', timeout=60))['token']
TIPOS = ','.join(['application/vnd.oci.image.index.v1+json', 'application/vnd.docker.distribution.manifest.list.v2+json',
                  'application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json'])
m = json.load(pedir(f'https://ghcr.io/v2/{REPO}/manifests/{TAG}', TIPOS))
if 'manifests' in m:
    d = next(x['digest'] for x in m['manifests'] if x.get('platform', {}).get('architecture') == 'amd64' and x['platform'].get('os') == 'linux')
    m = json.load(pedir(f'https://ghcr.io/v2/{REPO}/manifests/{d}', TIPOS))

def blob(digest, nombre):
    ruta = os.path.join(DIR, nombre)
    esperado = digest.split(':')[1]
    if os.path.exists(ruta) and hashlib.sha256(open(ruta, 'rb').read()).hexdigest() == esperado:
        return nombre
    for intento in range(6):
        try:
            h = hashlib.sha256()
            with pedir(f'https://ghcr.io/v2/{REPO}/blobs/{digest}') as r, open(ruta, 'wb') as f:
                while True:
                    c = r.read(1 << 20)
                    if not c: break
                    h.update(c); f.write(c)
            if h.hexdigest() == esperado:
                print('ok', nombre, flush=True)
                return nombre
            print('sha distinto, reintento', nombre, flush=True)
        except Exception as e:
            print('reintento', nombre, e, flush=True)
    sys.exit(f'no se pudo bajar {nombre}')

config = blob(m['config']['digest'], 'config.json')
capas = [blob(l['digest'], f"{l['digest'].split(':')[1]}.tar.gz") for l in m['layers']]
json.dump([{'Config': config, 'RepoTags': [f'ghcr.io/{REPO}:{TAG}'], 'Layers': capas}], open(os.path.join(DIR, 'manifest.json'), 'w'))
print('LISTO', len(capas), 'capas')
