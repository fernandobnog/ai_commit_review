# 📄 Documentação do Arquivo: `publish-npm.ps1`

## 📌 Visão Geral
O script PowerShell [`publish-npm.ps1`](file:///d:/GitHub/ai_commit_review/publish-npm.ps1) automatiza todo o fluxo de atualização de versão, integração de branches via Git e publicação de novas versões do pacote no registro público do NPM. O fluxo inclui validação de autenticação NPM, controle de conflitos no Git, mesclagem entre a branch de trabalho e a branch `master`, incremento automático de versão patch (`npm version patch`), compilação (`npm run build`), empacotamento (`npm pack`), publicação (`npm publish --access public`) e depreciação automática de versões legadas (`npm deprecate`).

---

## ⚙️ Parâmetros e Configurações Iniciais do PowerShell

- **`param([string]$Otp = "")`**: Parâmetro opcional para informar código OTP de autenticação em dois fatores (2FA) em ambientes não interativos (`npm run publish-npm -- -Otp <codigo>`), repassado para `npm publish` e `npm deprecate`.
- **`$ErrorActionPreference = "Stop"`**: Interrompe imediatamente a execução do script caso ocorra qualquer erro em um comando.

---

## 🛠️ Funções Auxiliares Internas

### `Verificar-GitLimpo`
- **Comando**: `git status --porcelain`
- **Comportamento**: Se houver qualquer arquivo modificado ou não rastreado no diretório de trabalho, exibe mensagem no console e encerra a execução com `exit 1`.

### `Verificar-ConflitosMerge`
- **Comando**: `git ls-files -u`
- **Comportamento**: Se houver arquivos não mesclados (conflitos ativos de merge), exibe mensagem de erro no console e encerra a execução com `exit 1`.

---

## 🔄 Fluxo de Execução Passo a Passo

### 1. Pré-validações de Ambiente e Autenticação
1. **Verificação de `package.json`**: Testa a existência de `.\package.json`. Se não encontrado, encerra a execução (`exit 1`).
2. **Verificação de Login NPM**: Executa `npm whoami *>&1 | Out-Null`. Em caso de erro (usuário deslogado), solicita execução de `npm login` e encerra a execução (`exit 1`).
3. **Leitura de Metadados**: Extrai as propriedades `version` (`$versaoAtual`) e `name` (`$nomePacote`) do `package.json`.
4. **Identificação da Branch Git**: Executa `git rev-parse --abbrev-ref HEAD` para armazenar o nome da branch atual (`$branchAtual`).
5. **Consulta de Versão no NPM**: Executa `npm show "$nomePacote" version` para obter a última versão publicada no registro NPM (`$versaoUltima`).

### 2. Validação da Condição de Publicação
O script define três modos válidos de publicação com base na comparação semântica (`[Version]`) entre `$versaoAtual` (`package.json`) e `$versaoUltima` (registro NPM):
- **Publicação Inicial (`$ehPublicacaoInicial`)**: Não existe versão anterior publicada no NPM e há versão definida localmente.
- **Incremento Normal (`$precisaIncrementar`)**: A versão local (`$versaoAtual`) é idêntica à última versão no NPM (`$versaoUltima`), exigindo incremento `npm version patch`.
- **Retomada de Versão Não Publicada (`$retomarVersaoNaoPublicada`)**: A versão local (`$versaoAtual`) já é superior à última versão publicada no NPM (`$versaoUltima`) — por exemplo, após interrupção de uma execução anterior já incrementada. Nesse modo, o script retoma a publicação sem incrementar a versão novamente e realinha a tag Git `v<versao>`.

Caso a versão local seja **inferior** à versão publicada no NPM, exibe mensagem informativa e encerra com `exit 1`.

### 3. Atualização e Sincronização Local
1. Executa `git pull origin $branchAtual --no-rebase --no-ff --no-squash --no-edit`.
2. Se houver alterações não commitadas na branch atual (`git status --porcelain`), executa:
   - `git add .`
   - `git commit --no-amend -m "Atualização da versão npm e outras alterações locais"`
   - `git push origin $branchAtual`

### 4. Integração na Branch `master` e Controle de Versão/Tags
1. Se `$branchAtual` for diferente de `master`, alterna para `master`, sincroniza via `git pull`, realiza `git merge --no-ff --no-squash --no-edit "$branchAtual"`, valida conflitos via `Verificar-ConflitosMerge` e executa `git push origin master`.
2. Valida se o repositório está limpo via `Verificar-GitLimpo`.
3. Caso esteja no modo `$precisaIncrementar`, executa `npm version patch` para incrementar a versão patch e gerar a tag Git correspondente; caso esteja em `$retomarVersaoNaoPublicada`, preserva a versão já incrementada no `package.json`.
4. Atualiza dependências executando `npm install`.
5. Verifica alterações em `package.json` e `package-lock.json` (`git status --porcelain`) e, somente se houver modificação pendente, realiza staging e commit `Bump version to <versaoPublicada>`.
6. Sincroniza commits e tags na `master`:
   - No modo `$retomarVersaoNaoPublicada`: atualiza a tag `git tag -f "v$versaoPublicada"`, envia `git push origin master` e `git push origin "refs/tags/v$versaoPublicada" --force`.
   - Nos demais modos: envia `git push origin master --tags`.

### 5. Sincronização de Retorno para a Branch de Trabalho
Se `$branchAtual` for diferente de `master`:
1. Alterna de volta para `$branchAtual`, sincroniza via `git pull` e mescla `master` de volta (`git merge --no-ff --no-squash --no-edit master`).
2. Valida conflitos via `Verificar-ConflitosMerge`, envia `git push origin "$branchAtual"` e executa `npm install`.

### 6. Build, Empacotamento, Publicação e Depreciação
1. Executa a compilação do pacote via `npm run build` (validando `$LASTEXITCODE`).
2. Executa o empacotamento local via `npm pack` (validando `$LASTEXITCODE`).
3. Publica o pacote no NPM com acesso público: `npm publish --access public` (validando `$LASTEXITCODE`).
4. Executa a depreciação de versões anteriores à versão minor publicada (`$versaoPublicada`):
   - `npm deprecate "$nomePacote@<$versaoMajorMinor.0" "Versão obsoleta, use $versaoPublicada ou superior"`
