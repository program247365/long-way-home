.PHONY: build serve check
export PATH := $(HOME)/.blood/bin:$(PATH)

build: ## dist/index.html, the whole game in one file
	bun build.mjs

serve: build ## play at http://127.0.0.1:8417
	python3 -m http.server 8417 --bind 127.0.0.1 --directory dist

check: ## everything: types, lints, rules, size budget, shipped wasm
	blood check
	blood lint
	blood test --release
	bun build.mjs
	bun smoke.mjs
