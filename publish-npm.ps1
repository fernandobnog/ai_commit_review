param(
    [string]$Otp = ""
)

# Define o comportamento de erro para parar a execução em caso de falha
$ErrorActionPreference = "Stop"

# Função para verificar se o diretório Git está limpo.
function Verificar-GitLimpo {
    $gitStatus = git status --porcelain
    if ($gitStatus) {
        Write-Host "Diretório de trabalho do Git não está limpo. Por favor, faça commit ou stash das suas alterações antes de atualizar a versão."
        exit 1
    }
}

# Função para verificar conflitos de merge.
function Verificar-ConflitosMerge {
    $mergeConflicts = git ls-files -u
    if ($mergeConflicts) {
        Write-Host "Erro: Conflito de merge detectado. Corrija os conflitos e tente novamente."
        exit 1
    }
}

# Verifica se o arquivo package.json existe
if (-not (Test-Path ".\package.json")) {
    Write-Host "Arquivo package.json não encontrado no diretório atual."
    exit 1
}

# Verifica se o usuário está logado no npm
try {
    npm whoami *>&1 | Out-Null # Redireciona stdout e stderr para Out-Null para suprimir a saída
    Write-Host "Usuário logado no npm."
}
catch {
    Write-Host "Você não está logado no npm. Por favor, faça login usando 'npm login'."
    exit 1
}

# Extrai dados do package.json
$packageJsonContent = Get-Content -Raw -Path ".\package.json" | ConvertFrom-Json
$versaoAtual = $packageJsonContent.version
$nomePacote = $packageJsonContent.name

# Obtém a branch atual
try {
    $branchAtual = git rev-parse --abbrev-ref HEAD
}
catch {
    $branchAtual = "Não em um repositório git"
    Write-Host "Aviso: Não foi possível determinar a branch git atual."
}


# Exibe informações de depuração
Write-Host "Versão atual no package.json: $versaoAtual"
Write-Host "Nome do pacote: $nomePacote"
Write-Host "Branch atual: $branchAtual"

# Verifica se o nome do pacote foi definido
if ([string]::IsNullOrEmpty($nomePacote)) {
    Write-Host "Nome do pacote não definido no package.json."
    exit 1
}

# Obtém a última versão disponível do pacote via npm
$versaoUltima = ""
try {
    # O comando npm show pode retornar múltiplas linhas se houver warnings, pegamos a última que deve ser a versão
    $npmShowOutput = npm show "$nomePacote" version
    if ($npmShowOutput -is [array]) {
        $versaoUltima = $npmShowOutput[-1]
    } else {
        $versaoUltima = $npmShowOutput
    }
}
catch {
    Write-Host "Não foi possível obter a última versão disponível do pacote $nomePacote via npm. Erro: $($_.Exception.Message)"
    # Considerar se deve sair ou permitir que o usuário decida se o pacote é novo
    # exit 1
}

if ([string]::IsNullOrEmpty($versaoUltima)) {
     Write-Host "Não foi possível obter a última versão via npm para o pacote $nomePacote. Isso pode ser normal se o pacote ainda não foi publicado."
     # Decide if you want to exit or continue. For a first publish, this is normal.
     # exit 1
} else {
    Write-Host "Última versão via npm: $versaoUltima"
}


# Define o modo de publicação conforme comparação entre versão local e versão publicada no NPM
$ehPublicacaoInicial = [string]::IsNullOrEmpty($versaoUltima) -and (-not [string]::IsNullOrEmpty($versaoAtual))
$precisaIncrementar = (-not $ehPublicacaoInicial) -and ([Version]$versaoAtual -eq [Version]$versaoUltima)
$retomarVersaoNaoPublicada = (-not $ehPublicacaoInicial) -and ([Version]$versaoAtual -gt [Version]$versaoUltima)

if ($ehPublicacaoInicial -or $precisaIncrementar -or $retomarVersaoNaoPublicada) {
    if ($ehPublicacaoInicial) {
        Write-Host "Nenhuma versão encontrada no NPM para '$nomePacote'. Prosseguindo com a publicação da versão inicial '$versaoAtual'."
    } elseif ($retomarVersaoNaoPublicada) {
        Write-Host "Versão local ($versaoAtual) superior à versão no NPM ($versaoUltima). Retomando publicação pendente sem novo incremento..."
    } else {
        Write-Host "Versões idênticas detectadas (local: $versaoAtual, npm: $versaoUltima). Executando o processo de atualização e publicação..."
    }

    # Atualiza a branch atual
    Write-Host "Atualizando branch '$branchAtual'..."
    git pull origin $branchAtual --no-rebase --no-ff --no-squash --no-edit

    $gitStatusPorcelain = git status --porcelain
    if ($gitStatusPorcelain) {
        Write-Host "Commitando alterações locais na branch '$branchAtual'..."
        git add .
        git commit --no-amend -m "Atualização da versão npm e outras alterações locais"
        git push origin $branchAtual
    }
    else {
        Write-Host "Nenhuma alteração não comitada encontrada na branch '$branchAtual'."
    }

    if ($branchAtual -ne "master") {
        Write-Host "Mudando para a branch 'master' e atualizando..."
        git checkout master
        git pull origin master --no-rebase --no-ff --no-squash --no-edit

        Write-Host "Mesclando branch '$branchAtual' na 'master'..."
        try {
            git merge --no-ff --no-squash --no-edit "$branchAtual" -m "Merge da branch $branchAtual"
        }
        catch {
            Write-Host "Erro: Falha ao mesclar a branch '$branchAtual' na 'master'. Verifique conflitos ou outros problemas."
            Verificar-ConflitosMerge
            exit 1
        }
        Verificar-ConflitosMerge

        Write-Host "Enviando alterações da 'master' para o repositório remoto..."
        git push origin master
    }

    # Verifica se o diretório Git está limpo antes de prosseguir
    Verificar-GitLimpo

    # Incrementa a versão (patch) somente quando local == npm
    if ($precisaIncrementar) {
        Write-Host "Incrementando a versão patch..."
        npm version patch
    } elseif ($retomarVersaoNaoPublicada) {
        Write-Host "Mantendo versão '$versaoAtual' já incrementada localmente."
    } else {
        Write-Host "Publicando versão inicial '$versaoAtual' definida no package.json."
    }

    # Atualiza o package-lock.json com a nova versão (e outras dependências)
    Write-Host "Atualizando package-lock.json e instalando dependências..."
    npm install

    $versaoPublicada = (Get-Content -Raw -Path ".\package.json" | ConvertFrom-Json).version
    $arquivosVersaoAlterados = git status --porcelain .\package.json .\package-lock.json
    if ($arquivosVersaoAlterados) {
        Write-Host "Adicionando package.json e package-lock.json atualizados ao commit..."
        git add .\package.json .\package-lock.json
        git commit --no-amend -m "Bump version to $versaoPublicada"
    }

    # Sincroniza tag e branch master no repositório remoto
    if ($retomarVersaoNaoPublicada) {
        Write-Host "Atualizando tag v$versaoPublicada e enviando 'master' para o remoto..."
        git tag -f "v$versaoPublicada"
        git push origin master
        git push origin "refs/tags/v$versaoPublicada" --force
    } else {
        Write-Host "Enviando nova versão e tags para 'master'..."
        git push origin master --tags
    }

    # Se partiu de outra branch, volta para ela, atualiza e mescla a master nela
    if ($branchAtual -ne "master") {
        Write-Host "Voltando para a branch '$branchAtual'..."
        git checkout "$branchAtual"
        Write-Host "Atualizando branch '$branchAtual' com as últimas alterações remotas..."
        git pull origin "$branchAtual" --no-rebase --no-ff --no-squash --no-edit
        Write-Host "Mesclando 'master' na branch '$branchAtual'..."
        try {
            git merge --no-ff --no-squash --no-edit master -m "Merge da branch master"
        }
        catch {
            Write-Host "Erro: Falha ao mesclar a branch 'master' na branch '$branchAtual'. Verifique conflitos ou outros problemas."
            Verificar-ConflitosMerge
            exit 1
        }
        Verificar-ConflitosMerge

        Write-Host "Enviando alterações da branch '$branchAtual' para o repositório remoto..."
        git push origin "$branchAtual"

        Write-Host "Executando npm install na branch '$branchAtual' após o merge..."
        npm install
    }

    Write-Host "Executando o build do pacote..."
    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "Empacotando o projeto..."
    npm pack
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "Publicando o pacote no npm..."
    if (-not [string]::IsNullOrEmpty($Otp)) {
        npm publish --access public --otp $Otp
    } else {
        npm publish --access public
    }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    # Deprecar versões antigas automaticamente
    Write-Host "Deprecando versões antigas..."
    $versaoPublicadaObj = [Version]$versaoPublicada
    $versaoMajorMinor = "$($versaoPublicadaObj.Major).$($versaoPublicadaObj.Minor)"
    if (-not [string]::IsNullOrEmpty($Otp)) {
        npm deprecate "$nomePacote@<$versaoMajorMinor.0" "Versão obsoleta, use $versaoPublicada ou superior" --otp $Otp
    } else {
        npm deprecate "$nomePacote@<$versaoMajorMinor.0" "Versão obsoleta, use $versaoPublicada ou superior"
    }

    Write-Host "Processo de atualização e publicação concluído com sucesso!"
}
else {
    Write-Host "A versão no package.json ($versaoAtual) é inferior à última versão no npm ($versaoUltima)."
    Write-Host "Atualize a versão local antes de publicar."
    exit 1
}

Write-Host "Script finalizado."
