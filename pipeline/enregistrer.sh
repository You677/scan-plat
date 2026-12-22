#!/usr/bin/env bash
# Range sur le site les fichiers notés dans /tmp/resultats.json (par run_pending.py) et met plats.json à jour (apply.py).
# On recommence si le site a bougé entre-temps : plusieurs plats peuvent se calculer à la même heure.
set -u
git config user.name "calcul-3d"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
cp pipeline/apply.py /tmp/apply.py
python3 -c "import json;print('\n'.join(f for r in json.load(open('/tmp/resultats.json')).values() for f in r or []))" | sed '/^$/d' > /tmp/fichiers.txt
tar -cf /tmp/sortie.tar -T /tmp/fichiers.txt
for i in 1 2 3 4 5 6; do
  git fetch -q --depth=1 --filter=blob:none origin "$GITHUB_REF_NAME" && git checkout -q -f --detach FETCH_HEAD || { sleep $((i * 2)); continue; }
  tar -xf /tmp/sortie.tar
  python3 /tmp/apply.py || exit 1
  git add --sparse plats/plats.json
  [ ! -s /tmp/a_ajouter.txt ] || git add --sparse --pathspec-from-file=/tmp/a_ajouter.txt
  while read -r d; do git rm -r -q --cached --sparse --ignore-unmatch "$d"; done < /tmp/a_retirer.txt
  git commit -q -m "${1:-Plat en 3D}" || exit 0
  git push -q origin "HEAD:$GITHUB_REF_NAME" && exit 0
  sleep $((i * 2))
done
exit 1
