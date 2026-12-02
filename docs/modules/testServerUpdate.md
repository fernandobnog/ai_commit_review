# 📄 Documentação do Módulo: `src/testServerUpdate.js`

## 📌 Visão Geral
O módulo `src/testServerUpdate.js` implementa o comando `acr updateTestServer`. Ele automatiza o fluxo de atualização e implantação para o ambiente de testes de projetos dockerizados, abrangendo validação/atualização do arquivo de versão (`versao.txt`), criação de commit assistido por IA, mesclagem preservando a linha histórica (`--no-ff --no-squash --no-edit`) entre a branch atual, `develop` e `teste`, envio para o repositório remoto (`push`) e retorno automático à branch original de trabalho.

---

## 🛠️ Dependências e Importações

### Dependências Nativas Node.js
- `fs`: Leitura e escrita síncrona do arquivo de versão `versao.txt`.
- `path`: Resolução e junção de caminhos para pastas Docker e arquivos de versão.
- `os`: Caractere de fim de linha nativo do SO (`os.EOL`).

### Dependências Externas
- `chalk`: Saídas estilizadas no console.
- `inquirer`: Prompts interativos de confirmação e validação de versão.

### Módulos Internos Importados
- [`src/gitUtils.js`](file:///d:/GitHub/ai_commit_review/src/gitUtils.js): `getCurrentBranch`, `mergeBranch`, `switchBranch`, `pushChanges`.
- [`src/createCommit.js`](file:///d:/GitHub/ai_commit_review/src/createCommit.js): `createCommit`.

---

## 🔄 Fluxos de Execução

### 1. Checagem Docker e Atualização de Versão (`dockerCheck`)
1. Pergunta ao usuário se o projeto é dockerizado (`Is the project dockerized?`). Se não for, encerra o processo com `process.exit(0)`.
2. Localiza pastas Docker no projeto (`getDockerFolders`):
   - Verifica a existência da pasta `./docker`.
   - Se não existir na raiz, varre os diretórios de primeiro nível (ignorando `node_modules` e `.git`) buscando subpastas denominadas `docker`.
   - Se nenhuma pasta Docker for encontrada, encerra o processo com `process.exit(0)`.
3. Para cada pasta Docker localizada:
   - Procura o arquivo `versao.txt`.
   - Exibe a versão atual contida no arquivo.
   - Pergunta se o usuário precisa atualizar a versão antes do commit.
   - Se sim, valida a entrada com o formato de regex `/^\d{4}\.\d{2}\.\d{3}$/` (`yyyy.nn.nnn`) e grava a nova versão no arquivo `versao.txt`.

### 2. Criação do Commit (`createCommit`)
- Executa o fluxo completo do módulo `createCommit.js` para realizar o staging e a mensagem de commit assistida por IA.
- Se o usuário abortar o commit (`createCommit` retorna `false`), o fluxo de atualização para teste é cancelado imediatamente sem executar merges ou levar alterações pendentes para `develop`/`teste`.

### 3. Integração e Merge de Branches com Preservação de Histórico (`mergeToTest`)
- Obtém e valida a branch atual via `getCurrentBranch(deps)` (lançando erro caso seja vazia ou `'unknown'`).
- Se a branch atual for `'test'` ou `'teste'`, executa `mergeBranch(currentBranch, 'develop', deps)` com `--no-ff --no-squash --no-edit` para sincronizar a branch de teste com `develop` sem perder a linha histórica, retornando a branch original.
- Se a branch atual for `'develop'`, executa `mergeBranch('develop', 'teste', deps)` com `--no-ff --no-squash --no-edit` e retorna `'develop'`.
- Para branches de feature/outras branches, executa `mergeBranch(currentBranch, 'develop', deps)`, em seguida `mergeBranch('develop', 'teste', deps)` (ambos com `--no-ff --no-squash --no-edit`), garante presença na branch `'teste'` e retorna o nome da branch original (`currentBranch`).

### 4. Finalização (`pushChanges` e Retorno à Branch Original)
- Executa `pushChanges(deps)` (`git push` com auto-upstream se necessário).
- Retorna automaticamente para a branch original de trabalho (`switchBranch(originalBranch, deps)`), evitando que o desenvolvedor permaneça indevidamente em `develop` após atualizar a partir de uma feature branch.

---

### `updateServerToTest(deps = {})`
- **Descrição**: Função assíncrona principal que executa a sequência: `dockerCheck` ➔ `createCommit` (cancelando se abortado) ➔ `mergeToTest` ➔ `pushChanges` ➔ `switchBranch(originalBranch)`.

---

## 🧪 Testes e Isolamento de Efeitos Colaterais
- A injeção de dependências (`deps.createCommitFn`, `deps.mergeBranchFn`, `deps.switchBranchFn`, `deps.pushChangesFn`) é mandatória na execução de testes automatizados para impedir staging, commits ou trocas de branch no repositório de trabalho.
