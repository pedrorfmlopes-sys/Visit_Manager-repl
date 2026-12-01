# Seguidores, portal de clientes e Visit Manager — relatório

Data: 1 de dezembro de 2026. Desenvolvimento local, sem publicação.

## Objetivo e resultado

Gerir as pessoas que acompanham uma obra na própria ficha do projeto; usar essa atribuição no portal de clientes e na consulta pessoal do Visit Manager; mostrar o estado dos conteúdos partilhados e permitir resolver avisos identificáveis.

### Seguidores

- Novo botão **Seguidores** na obra e **Seguidores deste interveniente** no interveniente.
- Seleção individual de pessoas da equipa e contactos externos. São apresentados apenas contactos de intervenientes ativos; os externos precisam de uma conta de portal ativa e inequivocamente associada. Ser contacto da mesma empresa não concede acesso automaticamente.
- Âmbito **Obra** ou **Só este interveniente**. A atribuição à obra abrange os intervenientes autorizados e prevalece sobre uma atribuição repetida. O ecrã indica **Acesso pela obra** e mostra quem segue apenas intervenientes específicos.
- A gravação é transacional, valida a revisão e mantém um histórico das alterações. Uma edição concorrente é recusada, conservando a seleção para revisão.
- No portal, uma conta sem atribuição de seguidor não pode consultar a obra nem os objetos associados, incluindo tentativas por ligação direta. Os controlos anteriores de entidade, destinatário, documento e perfil continuam a limitar o conteúdo; seguir uma obra não revela dados privados de outras empresas.
- Retirar um seguidor afeta as consultas seguintes. Outros âmbitos que a pessoa continue a seguir mantêm-se. Conteúdo já visto ou descarregado não pode ser recuperado remotamente.

### Equipa no Visit Manager

- Nova área **Projetos → Obras que sigo**, com intervenientes, fase, propostas identificadas e documentos disponíveis.
- Associação pessoal feita uma vez: sessão autenticada no InvoiceStudio gera um código válido durante dez minutos e utilizável uma única vez. O Visit associa-o à conta que está realmente autenticada. O navegador não escolhe o utilizador a representar.
- A credencial individual fica cifrada no servidor Visit; o Invoice guarda apenas o resumo criptográfico. Não é feita autenticação pela simples coincidência de endereços de email. Revogação da associação e bloqueio da conta são verificados.
- A conta que segue a obra vê os conteúdos ligados a essa obra que os seus módulos permitem. Quem segue apenas um interveniente recebe propostas desse cliente e documentos com associação/classificação inequívoca; documentos mistos ou sem classificação suficiente ficam ocultos.
- O acesso por seguidores não exige uma segunda atribuição à carteira comercial do Visit. A consulta anterior por contactos da carteira continua disponível num painel separado e conserva as suas regras anteriores.

### Partilha e avisos na obra

- Botão **Visit Manager** na ficha: apresenta conteúdo disponível, não partilhado, parcialmente disponível ou a precisar de revisão, com motivo e ações.
- A seleção da ligação é automática quando há apenas uma; com várias exige escolha. A revisão inclui título, contactos abrangidos e fase opcional. Uma revisão de conteúdo desatualizada é recusada.
- Pré-visualização usa a mesma leitura de conteúdos do consumidor por contactos. Explica que não simula a carteira de uma pessoa específica. Não corresponde à vista pessoal de um seguidor da equipa.
- **Dados InvoiceStudio** passa a consultar avisos atuais da área selecionada. Exibe proposta/cliente/obra legíveis, abre o registo para correção e permite manter expressamente trabalho interno ou histórico.
- Conflitos apresentam valores para comparação e uma escolha explícita dos dados a conservar. Uma decisão desatualizada é recusada. Uma alteração posterior reabre o aviso quando aplicável.
- Verificar avisos e resolver uma decisão não executa a antiga sincronização bidirecional nem envia mensagens.

## Validação

Os resultados finais e imagens estão no dossier de entrega, identificados em `IDENTIDADE.json` e `MANIFESTO_SHA256.txt`.

- **30 testes automáticos aprovados, zero falhas e zero omitidos**, sobre a imagem Invoice final. Incluem SQLite e PostgreSQL, âmbito de seguidores, contacto ambíguo, exclusão de outro contacto da mesma empresa, propostas associadas, código expirado/reutilizado, identidade falsa, conta bloqueada, revogação, documentos, permissões anteriores e resolução concorrente de avisos.
- **Ensaio Chromium real**, com o servidor de produção Invoice em Docker e Visit em Docker/Vite, PostgreSQL 17 descartável e dados fictícios. Percursos detalhados e resultado final em `browser-results.json`; capturas reais em `capturas/`.
- O ensaio cobre escolha/gravação/herança de seguidores; consulta de disponibilidade na obra; associação de duas contas pessoais; obra completa versus um interveniente; PDF permitido com bytes conferidos e PDF misto recusado; contactos Ana/Bruno da mesma empresa no portal; retirada de acessos e documentos; resolução de aviso e comparação de valores.
- Verificados ainda Origin inválido na associação, tentativa de escolher outro utilizador por parâmetro e impossibilidade de gerar código pessoal com a conta técnica Basic. A resposta ao navegador não contém a credencial individual.
- Três consultas HTTP anteriores por contactos (A, A+B, nenhum) continuam a passar no arranque da fixture.
- Build Invoice com `deploy/Dockerfile` aprovado. Build Visit, `npm run build` e `npm run check -- --incremental false` aprovados. Chromium desktop 1440×1100 e captura de disposição móvel 390×844; não se afirma ensaio completo num telefone físico.

### Falhas encontradas e corrigidas

A primeira passagem no navegador detetou os novos ficheiros estáticos fora da lista servida pelo módulo. Corrigido e repetido. O ensaio encontrou também um falso aviso de alterações pendentes depois de guardar seguidores, corrigido usando o estado real da edição. Dados incompletos da fixture e seletores do guião foram corrigidos. A recusa antiga de download devolvia HTTP400; passou a HTTP403. Foi ainda corrigida a remoção de destinatários revogados numa partilha e preservada a pré-visualização interna por entidade, sem dispensar seguidores nas sessões autenticadas do portal.

Três testes antigos assumiam que uma atribuição por empresa bastava: as fixtures foram atualizadas para criar seguidores explícitos, mantendo os testes das restantes restrições. Todos passaram depois.

O build Visit e o verificador TypeScript tiveram inicialmente impedimentos de escrita em diretórios temporários/cache do contentor protegido; foram repetidos com destinos temporários apropriados e sem cache incremental. Não se alterou o código para esconder erros de tipos.

Os registos da fixture podem conter `project.proposal.retirement.failed`, porque a cópia sintética não inclui propostas históricas referenciadas no arranque. O relatório de execução conserva estes erros; não se afirma que o log global esteja vazio.

## Limitações e preparação para publicação

- **Não publicado**. Não foram alterados dados, ligações, credenciais, configurações ou serviços de produção. Nenhum push, deploy, migração de produção, email ou convite foi enviado.
- A nova exigência no portal aplica-se também às obras antigas: atribuições anteriores apenas por empresa não substituem seguidores. Antes da ativação em produção será necessário preparar/rever os contactos que devem manter acesso. Não foi inventada uma migração que autorize todos os contactos.
- A pessoa precisa primeiro de uma conta ativa no portal. A criação/aceitação de convites existentes não foi repetida neste ensaio, que usa contas sintéticas ativas.
- A consulta pessoal Visit desta entrega apresenta as propostas e documentos ligados ao projeto nativo. Não transporta a conversa completa, o histórico de visitas ou todos os anexos exclusivos do módulo Projetos. Propostas aparecem identificadas; não foi acrescentado um editor de propostas dentro do Visit. Anexos sem atribuição inequívoca a um interveniente não aparecem no âmbito limitado.
- Não foram testados produção autenticada, HTTPS entre serviços reais, armazenamento remoto, carga/latência, vários espaços simultâneos, outros navegadores ou o pacote desktop Windows. O Visit foi executado em Docker/Vite; o bundle de produção compilou, mas o Dockerfile de publicação Visit não foi executado neste trabalho.
- Fonte Invoice isolada sobre `1d41f91`, equivalente de execução da publicação `ef9f373` segundo a continuidade existente. Fonte Visit proveniente do arquivo anteriormente verificado `f0b4421`; foi criada uma base Git local sintética `92be043`. Não foi possível confirmar neste trabalho qual é a revisão atualmente publicada do Visit. Antes de publicar, integrar/verificar estas alterações sobre a revisão real de ambas as aplicações e repetir o ensaio Docker da candidata exata.
- As novas tabelas de seguidores/auditoria e associações pessoais têm controlo de acesso no servidor e RLS. São criadas pelos inicializadores existentes no arranque/primeiro uso. Nenhuma destas alterações foi aplicada a bases de produção nesta entrega.
- A worktree e a fonte Visit estão guardadas localmente, com patch e arquivo no dossier. As aplicações NAS permanentes, os originais OneDrive e as alterações de outros trabalhos foram preservados.
