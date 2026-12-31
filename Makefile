.PHONY: build serve check publish
# build.mjs finds blood through PATH. Recipes name it in full, because macOS make looks commands up in the old PATH.
export PATH := $(HOME)/.blood/bin:$(PATH)
BLOOD := $(HOME)/.blood/bin/blood

build: ## dist/index.html, the whole game in one file
	bun build.mjs

serve: build ## play at http://127.0.0.1:8417
	python3 -m http.server 8417 --bind 127.0.0.1 --directory dist

check: ## everything: types, lints, rules, size budget, shipped wasm
	$(BLOOD) check
	$(BLOOD) lint
	$(BLOOD) test --release
	bun build.mjs
	bun smoke.mjs

publish: check ## put the checked dist/index.html on GitHub Pages
	git fetch -q origin gh-pages
	tree=$$(printf '100644 blob %s\tindex.html\n' $$(git hash-object -w dist/index.html) | git mktree) && \
	commit=$$(git commit-tree $$tree -p FETCH_HEAD -m "Publish $$(git rev-parse --short HEAD)") && \
	git push origin $$commit:refs/heads/gh-pages
