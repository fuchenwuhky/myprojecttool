# 静态解析指定 PowerShell 源文件；只输出位置、数值及错误类别，不执行源文件。
param([Parameter(Mandatory=$true)][string]$SourcePath)
$ErrorActionPreference = 'Stop'

# 判断节点是否属于当前函数或回调；排除其他嵌套函数和回调的控制分支。
function Test-OwnedNode($Node, $Owner) {
    $current = $Node.Parent
    while ($null -ne $current -and $current -ne $Owner) {
        if ($current -is [System.Management.Automation.Language.FunctionDefinitionAst]) { return $false }
        if ($current -is [System.Management.Automation.Language.FunctionMemberAst]) { return $false }
        if ($current -is [System.Management.Automation.Language.ScriptBlockExpressionAst]) { return $false }
        $current = $current.Parent
    }
    return $current -eq $Owner
}

# 获取判断或循环控制层数；父函数不累计嵌套函数里的判断。
function Get-ControlDepth($Node, $Owner) {
    $depth = 0
    $current = $Node
    $controls = @('IfStatementAst', 'ForStatementAst', 'ForEachStatementAst', 'WhileStatementAst', 'DoWhileStatementAst', 'DoUntilStatementAst', 'SwitchStatementAst')
    while ($null -ne $current -and $current -ne $Owner) {
        if ($controls -contains $current.GetType().Name) { $depth += 1 }
        $current = $current.Parent
    }
    return $depth
}

# 按路线计数当前节点的分支；elseif 各算一次，switch 不计默认项。
function Get-BranchCost($Node) {
    $kind = $Node.GetType().Name
    if ($kind -eq 'IfStatementAst') { return $Node.Clauses.Count }
    if ($kind -eq 'SwitchStatementAst') { return $Node.Clauses.Count }
    if (@('ForStatementAst', 'ForEachStatementAst', 'WhileStatementAst', 'DoWhileStatementAst', 'DoUntilStatementAst', 'CatchClauseAst', 'TernaryExpressionAst') -contains $kind) { return 1 }
    if ($kind -eq 'BinaryExpressionAst') {
        if (@('And', 'Or', 'NullCoalesce') -contains $Node.Operator.ToString()) { return 1 }
    }
    return 0
}

# 对实现体统计有效令牌行数；注释和空行不计，不输出令牌文字。
function Get-CodeLineCount($Body, $Tokens, $Source) {
    $lines = New-Object 'System.Collections.Generic.HashSet[int]'
    $sourceLines = $Source.Split("`n")
    foreach ($token in $Tokens) {
        if (@('Comment', 'NewLine', 'EndOfInput') -contains $token.Kind.ToString()) { continue }
        if ($token.Extent.EndOffset -le $Body.Extent.StartOffset) { continue }
        if ($token.Extent.StartOffset -ge $Body.Extent.EndOffset) { continue }
        for ($line = $token.Extent.StartLineNumber; $line -le $token.Extent.EndLineNumber; $line += 1) {
            if ($sourceLines[$line - 1].Trim().Length -gt 0) { [void]$lines.Add($line) }
        }
    }
    return $lines.Count
}

# 判断实现之前是否有相邻说明；只证明说明存在，准确性留给人工复核。
function Test-Description($Node, $Tokens, $Source) {
    $startOffset = Get-DescriptionStart $Node
    $previous = $null
    foreach ($token in $Tokens) {
        if ($token.Kind.ToString() -ne 'Comment') { continue }
        if ($token.Extent.EndOffset -le $startOffset) { $previous = $token }
    }
    if ($null -eq $previous) { return $false }
    if ($Node.Extent.StartLineNumber - $previous.Extent.EndLineNumber -gt 2) { return $false }
    $gap = $Source.Substring($previous.Extent.EndOffset, $startOffset - $previous.Extent.EndOffset)
    return $gap -match '^\s*(?:(?:static|hidden)\s+)*$' -and $previous.Text.Trim('#', ' ', "`r", "`n").Length -ge 4
}

# 从方法返回类型开始核对相邻说明；构造方法和普通函数保持原语法位置。
function Get-DescriptionStart($Node) {
    if ($Node -is [System.Management.Automation.Language.FunctionMemberAst]) {
        if ($null -ne $Node.ReturnType) { return [Math]::Min($Node.Extent.StartOffset, $Node.ReturnType.Extent.StartOffset) }
    }
    return $Node.Extent.StartOffset
}

# 类方法的内部函数节点不重复计数；普通函数、类方法和匿名脚本块分别检查。
function Test-Implementation($Node) {
    if ($Node -is [System.Management.Automation.Language.FunctionMemberAst]) { return $true }
    if ($Node -is [System.Management.Automation.Language.ScriptBlockExpressionAst]) { return $true }
    if ($Node -is [System.Management.Automation.Language.FunctionDefinitionAst]) {
        return $Node.Parent -isnot [System.Management.Automation.Language.FunctionMemberAst]
    }
    return $false
}

# 统计一项函数或回调的指标及说明；参数计数包含函数头和 param 块。
function Measure-Implementation($Node, $Tokens, $Source) {
    $body = $Node.Body
    if ($Node -is [System.Management.Automation.Language.ScriptBlockExpressionAst]) { $body = $Node.ScriptBlock }
    $nodes = $body.FindAll(
        # 收集语法节点后再检查所属范围，不运行任何节点。
        { param($item) return $true }, $true)
    $complexity = 1
    $depth = 0
    foreach ($item in $nodes) {
        if (-not (Test-OwnedNode $item $body)) { continue }
        $complexity += Get-BranchCost $item
        $depth = [Math]::Max($depth, (Get-ControlDepth $item $body))
    }
    $parameters = 0
    if ($null -ne $Node.Parameters) { $parameters = $Node.Parameters.Count }
    if ($null -ne $body.ParamBlock) { $parameters += $body.ParamBlock.Parameters.Count }
    return [PSCustomObject]@{
        line = $Node.Extent.StartLineNumber
        lines = Get-CodeLineCount $body $Tokens $Source
        depth = $depth
        complexity = $complexity
        parameters = $parameters
        description = Test-Description $Node $Tokens $Source
    }
}

try {
    $source = [IO.File]::ReadAllText($SourcePath)
    $tokens = $null
    $parseErrors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseInput($source, [ref]$tokens, [ref]$parseErrors)
    if ($parseErrors.Count -gt 0) {
        [Console]::WriteLine('{"syntax":false,"implementations":[]}')
        exit 1
    }
    $implementations = $ast.FindAll(
        # 识别具实现的函数及匿名脚本块；函数体自身不重复计数。
        { param($item) return Test-Implementation $item }, $true)
    $records = @()
    foreach ($item in $implementations) { $records += Measure-Implementation $item $tokens $source }
    $result = [PSCustomObject]@{ syntax = $true; implementations = @($records) }
    [Console]::WriteLine(($result | ConvertTo-Json -Depth 6 -Compress))
} catch {
    [Console]::WriteLine('{"syntax":false,"implementations":[]}')
    exit 1
}
