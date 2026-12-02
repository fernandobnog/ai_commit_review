# 📄 Documentação do Módulo: `src/gitBranch.js`

## 📌 Visão Geral
O módulo `src/gitBranch.js` gerencia operações de trocas de branch, atualizações (`pull`/`push`), stash automático com rollback resiliente e identificação/resolução de conflitos de merge.

---

## 🛠️ Dependências
- `src/gitCore.js`: `executeGitCommand`
- `chalk`, `fs`, `path`, `os`, `child_process`

---

## 🔄 Funções e Constantes Exportadas
- `SAFE_PULL_CMD`: Constante com o comando padrão de pull seguro (`git pull --no-rebase --no-ff --no-squash --no-edit`), garantindo que sincronizações remotas nunca façam rebase, squash ou fast-forward.
- `SAFE_MERGE_FLAGS`: Constante com as flags obrigatórias de merge (`--no-ff --no-squash --no-edit`), garantindo sempre a criação de merge commit e preservação da linha histórica.
- `isValidBranchName(branch)` e `assertSafeBranchName(branch)`: Validam e higienizam nomes de branches contra caracteres de shell (prevenção de Command Injection).
- `getDeps(deps)`: Retorna fábrica de dependências com fallbacks seguros (`executeGitCommandFn`, `execSyncFn`, `editor`).
- `getCurrentBranch(deps)`: Retorna o nome da branch ativa.
- `listBranches(deps)`: Lista branches locais.
- `isNoTrackingError(error)`: Detecta se o erro retornado pelo Git é referente a branch local sem rastreamento remoto (`no tracking information`, `has no upstream branch`, `couldn't find remote ref`).
- `pullChanges(deps)`: Executa `git pull --no-rebase --no-ff --no-squash --no-edit` (`SAFE_PULL_CMD`). Em branches locais sem rastreamento remoto, avisa amigavelmente e segue o fluxo sem travar o processo. Em outros erros, propaga a exceção para o motor de diagnóstico.
- `pushChanges(deps)`: Executa `git push`. Se a branch local ainda não tiver upstream configurado (`isNoTrackingError`), cria automaticamente o rastreamento remoto via `git push -u origin "<branch>"` para preservar a linha da branch no remoto. Propaga outras exceções para diagnóstico inteligente.
- `switchBranch(branch, deps)`: Valida o nome da branch, faz stash defensivo e sincroniza com `pullChanges()`. Evita checkout/pull redundante quando já está na branch alvo.
- `restoreStashOrRollback(originalBranch, deps)`: Restaura stash com rollback seguro utilizando `pullChanges()` em caso de conflito.
- `mergeBranch(fromBranch, toBranch, deps)`: Valida ambos os nomes de branch, bloqueia self-merge, sincroniza e envia `fromBranch` (criando upstream automaticamente se necessário), alterna para `toBranch` e executa `git merge --no-ff --no-squash --no-edit "<fromBranch>"`, preservando o commit de merge e a linha histórica. Finaliza com `pullChanges()` seguido de `pushChanges()`.
- `checkConflicts(deps)`: Retorna lista de arquivos em conflito (`UU`).
- `getConflictDiff(file, deps)`, `writeConflictToTempFile(file, diff)`, `openFileInEditor(tempFilePath, deps)`, `updateFileFromTemp(file, tempFilePath, deps)`: Resolução de conflitos de merge.

---

## 🧪 Testes e Isolamento de Efeitos Colaterais
Todas as funções em `gitBranch.js` suportam injeção de dependências (`executeGitCommandFn`, `execSyncFn`, `editor`) através de `getDeps()`. Nos testes automatizados, todas as invocações devem fornecer mocks para evitar execuções de `git checkout`, `git stash`, `git merge`, `git pull` ou `git push` no repositório real. Cobertura: **100.00% lines**, **100.00% branches** e **100.00% functions**.
