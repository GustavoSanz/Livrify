param(
    [switch]$BumpVersion,
    [string]$Changelog = "",
    [switch]$NoGitHubPush,
    [switch]$Staging
)

$bridge = "C:\Users\Gustavo\.binaos\publish_to_stoppstore.ps1"
if (-not (Test-Path $bridge)) {
    throw "Bridge script nao encontrado: $bridge"
}

& $bridge -Project livrify -BumpVersion:$BumpVersion -Changelog $Changelog -NoGitHubPush:$NoGitHubPush -Staging:$Staging
exit $LASTEXITCODE
