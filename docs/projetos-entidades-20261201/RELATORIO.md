# Projetos das entidades no Visit Manager — relatório de desenvolvimento

Data: 01/12/2026. Entrega local; sem publicação, push, migração ou alteração de dados/configuração de produção.

## Objetivo e comportamento

A ficha de uma entidade deve identificar as obras em que participa, mesmo quando o utilizador não pode consultar os detalhes. O acesso à própria entidade continua obrigatório.

O Invoice disponibiliza uma projeção mínima, delimitada pela organização e área da ligação: identificador, nome e referência. O Visit valida a entidade local autorizada e a correspondência importada; o navegador não escolhe a identidade de origem. O servidor acrescenta apenas a indicação de acesso. Não envia estado, fase, valores, participantes, propostas, documentos ou comentários nesta listagem, mesmo para os cartões desbloqueados.

As participações atuais do dossier prevalecem sobre linhas nativas antigas, incluindo quando o dossier ficou sem intervenientes. Não há correspondência por nomes. Uma entidade com vários papéis aparece uma vez; papéis ambíguos não são publicados. Obras históricas continuam identificáveis quando a entidade mantém uma participação. Uma identidade ambígua, inativa ou de outra área não permite associar obras.

**Abrir projeto** usa o leitor autorizado existente: segue a associação pessoal quando há permissão por seguidores, ou a partilha por contacto quando esta permanece válida. Estes leitores e os downloads voltam a validar os acessos no servidor. A listagem não atribui seguidores, não importa projetos e não modifica a carteira.

A interface mostra nome/referência, bloqueio explícito e orientação para obter acesso ou associar a conta. Atualiza ao regressar à janela, por botão e periodicamente; limpa os cartões durante nova consulta e mostra erros distintos da ausência de projetos. O portal de clientes mantém a política anterior.

## Implementação

- Invoice: endpoint servidor-servidor `entity-projects`; reutilização da resolução de identidade das participações, separando-a da publicação de papéis; rota HTTP e testes.
- Visit: endpoint autenticado `/api/contact-access/entity-projects`; projeção estrita por lista de campos; revalidação de sessão, carteira, origem e mapeamentos depois das consultas remotas.
- A associação pessoal e respetivas verificações foram extraídas para reutilização, conservando os tokens apenas no servidor.
- Ficha da entidade com cartões mínimos e ligação aos detalhes por seguidores; mensagem específica para uma ligação direta que perdeu acesso.
- Sem novos esquemas ou migrações nesta funcionalidade. Mantêm-se os requisitos da entrega anterior de seguidores.

## Bases e isolamento

Invoice: trabalho na worktree `codex/visit-project-sharing-20261201`, sobre o trabalho preparado 4884a04. As candidatas de ensaio foram montadas a partir da fonte publicada d4e4f2434e90a1e1e6099934c245a24c615b1b57 e apenas das alterações desta tarefa.

Visit: checkout isolado `codex/entity-project-index-20261201`, com uma base Git sintética criada a partir da fonte publicada 50bbb822d67453a4a13fe06f431d01e260e42841. Não confundir o commit sintético local com a ancestralidade remota; o patch tem de ser integrado na revisão real quando for pedida a publicação.

Foram preservados o repositório principal com alterações de outros trabalhos, os serviços NAS permanentes e os originais OneDrive.

## Verificação

Resultados finais e imagens: consultar `IDENTIDADE.json`, logs e `browser-results.json` no dossier. As candidatas usam os Dockerfiles de produção das duas aplicações, com dados e contas fictícios. Visit executa o bundle em `NODE_ENV=production`; navegador e comunicação entre aplicações por HTTPS local; PostgreSQL 17 descartável e TLS validado pelo Visit.

- Invoice: testes SQLite e PostgreSQL de seguidores, projeção de participações, isolamento, identidade ambígua/inativa, dossier vazio, múltiplos papéis, obras históricas, permissões e downloads.
- Visit: verificação TypeScript; teste de integração com PostgreSQL e teste da projeção mínima. Campos privados adicionais são descartados. A retirada de acesso durante uma consulta remota impede a devolução da lista. Alterar a consulta não desbloqueia downloads.
- Navegador: ficheiro `tests/integration/entityProjectIndexBrowser.mjs`, executado contra as duas aplicações Docker. Percursos e capturas finais descritos no resultado anexo.

### Resultados finais comprovados

| Verificação | Resultado |
| --- | --- |
| Dockerfile de produção Invoice | PASS; imagem `7e10b4e1e92cb7dcb7e203969429b1b06d85ea2af36195805b7a07de48aa9af4` |
| Dockerfile de produção Visit | PASS; imagem `0a5b1c6d9f524391303be145acfc3c596258a3fc0643867a1f50c296cab92fb4` |
| Invoice, SQLite + PostgreSQL | 6 testes PASS, 0 falhas, 0 ignorados |
| Visit, TypeScript + PostgreSQL + projeção | Tipos PASS; 2 testes PASS, 0 falhas, 0 ignorados |
| Chromium, candidatas finais | 4 grupos completos PASS, 0 erros JavaScript, 8 recusas HTTP 404 esperadas |
| Capturas reais | 8; desktop e janela 390×844 |
| Identidade do código Invoice | Os 4 ficheiros runtime alterados coincidem por SHA256 com os ficheiros dentro da imagem |
| Estado final fictício, SQL READ ONLY | 3 obras, 0 seguidores após retirada, 2 auditorias, 1 associação pessoal; 0 apresentações de obra partilhadas; autorização da entidade retirada |

Percursos: ficha com obra acessível e bloqueada; abertura pela partilha e PDF permitido; abertura por seguidor limitado depois de retirar a apresentação antiga; PDF misto recusado; portal com Ana autorizada e Bruno recusado; retirada do seguidor; ligação direta recusada; nome da obra preservado; vista móvel; offline sem cartões antigos; acesso à própria entidade retirado.

As capturas `01`, `03`, `04`, `06`, `07` e `08` foram inspecionadas visualmente. Não foram geradas nem alteradas para simular resultados. Os nomes são dados fictícios da fixture.

## Falhas encontradas e correções

1. Preparação do laboratório: permissões de leitura do certificado fictício, montagem de um ficheiro inexistente sob uma pasta somente de leitura e comprimento insuficiente da chave fictícia Visit. Corrigidos apenas no laboratório. Os primeiros testes PostgreSQL falharam durante a limpeza da base (`terminating connection due to administrator command`); passaram depois da inicialização completa da fixture. A primeira mensagem não preservou a causa original, pelo que não é apresentada como diagnóstico definitivo.
2. Primeiro ensaio de navegador: seletor de teste demasiado restrito ao retirar uma partilha. Corrigido e repetido desde uma base limpa; não era falha da interface.
3. Segundo ensaio: após retirar o seguidor, a ligação direta mostrava uma mensagem genérica sobre não seguir obras. Corrigida no produto para explicar a falta de acesso à obra concreta; imagem Visit reconstruída e percurso repetido.

4. No ensaio offline, a proteção já existente do Visit remove a própria ficha ao perder a ligação. O teste esperava prematuramente um botão dentro dessa ficha. Foi corrigido para verificar o indicador Offline e a ausência dos cartões, sem relaxar a proteção nem alterar o produto.

Os registos das tentativas conservam estas falhas; não são apresentados como resultados aprovados.

## Limitações e pendências

- Não publicado. Antes de publicar é necessário integrar as alterações nas revisões atuais de ambas as aplicações e repetir a verificação exigida para a candidata efetivamente enviada.
- Não houve consulta autenticada desta funcionalidade em produção, nem login de clientes reais, alteração de seguidores reais ou importação de dados reais.
- A listagem requer a ligação e a consulta de contactos ativas, importação atual da origem e acesso à entidade. Entidades locais sem correspondência importada não podem ser identificadas por aproximação; apresentam orientação para verificar a ligação.
- Ensaios de navegador em Chromium. O tamanho 390×844 representa um ecrã móvel, não um telefone físico; sem certificação de outros navegadores ou desktop Windows.
- Quando a ligação cai, a proteção global já existente no Visit oculta a ficha e mostra o indicador **Offline**, junto do texto antigo **Entidade não encontrada**. Esta mensagem global continua pouco precisa; não foi alterada nesta entrega. A nova listagem não mantém cartões antigos nem concede acesso offline.
- Sem ensaio de carga ou de milhares de projetos. A pesquisa resolve as participações de cada obra da área; não foi introduzida uma cache que prolongue permissões antigas.
- O leitor por seguidores mantém os limites da entrega anterior: não transporta o histórico/conversa completo nem o editor de propostas, e documentos sem associação inequívoca continuam reservados.
- O logger da fixture registou 1 ocorrência `project.proposal.retirement.failed`, pela ausência das propostas históricas esperadas na base fictícia. Está conservada em `http-results.json`; os percursos desta entrega passaram. Não se afirma que o log global esteve vazio nem que esta ocorrência foi observada em produção.
