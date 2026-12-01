# Projetos na ficha da entidade — guia de utilização

Esta alteração foi preparada para o Visit Manager e depende da atualização conjunta do InvoiceStudio. Ainda não foi publicada.

## O que muda

Ao abrir uma entidade, podes ver os nomes e as referências das obras em que participa, mesmo quando não podes consultar os detalhes. A lista não atribui acessos nem adiciona seguidores.

## Antes de começar

- Tens de ter acesso à entidade no Visit Manager.
- A ligação ao InvoiceStudio e a consulta de contactos têm de estar ativas, com os contactos dessa origem importados.
- Para usar os acessos por seguidores, associa uma vez a tua conta pessoal do InvoiceStudio em **Projetos → Obras que sigo**. Usa a conta que foi adicionada como seguidora.

Não precisas de repetir a importação dos contactos para cada consulta: a lista de projetos é consultada no InvoiceStudio quando abres ou atualizas a ficha.

## Consultar os projetos

1. No Visit Manager, entra em **Entidades**.
2. Abre a entidade pretendida.
3. Procura **Projetos em que participa**.
4. Cada cartão mostra o nome da obra e a referência, quando existe.
5. Se tiveres acesso, carrega em **Abrir projeto**. A aplicação abre os conteúdos permitidos pela partilha existente ou pelos teus seguidores.
6. Se aparecer **Sem acesso aos detalhes**, podes identificar a obra, mas não abrir os seus dados. Pede ao responsável pela obra que te adicione em **Seguidores**, no InvoiceStudio.
7. Se já fores seguidor e o cartão continuar bloqueado, abre **Obras que sigo** através da ligação apresentada, associa a tua conta e volta à entidade. Carrega em **Atualizar projetos**.

Exemplo: a Empresa A participa na Obra Norte e na Obra Sul. Tens acesso à Norte: aparece **Abrir projeto**. Na Sul aparece **Sem acesso aos detalhes**. A Sul não mostra valores, estado, fase, propostas, documentos, comentários ou outros intervenientes.

## Depois de alterar seguidores

1. O responsável abre a obra no InvoiceStudio e guarda os **Seguidores**.
2. No Visit Manager, volta à entidade e carrega em **Atualizar projetos**.
3. Se o acesso tiver sido retirado, o nome da obra continua visível enquanto a entidade participar nela. Os detalhes e os downloads passam a ser recusados nas consultas seguintes.
4. Uma ligação antiga para os detalhes volta a verificar a permissão: guardar o endereço não mantém o acesso.

Se houver uma partilha por contacto que continue válida, esse acesso continua disponível. Retirar um seguidor não elimina uma partilha independente já autorizada.

## Entender as mensagens

| Mensagem | O que fazer |
| --- | --- |
| **A consultar projetos…** | Aguarda a resposta da ligação. |
| **Sem acesso aos detalhes** | Pede acesso ao responsável; se já és seguidor, confirma a associação da tua conta. |
| **Não há projetos associados a esta entidade no InvoiceStudio.** | A consulta terminou e não encontrou participações associadas a esta entidade. |
| **Liga-te à Internet para consultar os projetos.** | Restabelece a ligação e atualiza. A mensagem não significa que a entidade não tem projetos. O Visit também pode mostrar **Offline** e ocultar a própria ficha até voltar a verificar o acesso. |
| **Confirma o acesso e a importação dos contactos.** | Pede ao administrador para confirmar a tua autorização e a correspondência da entidade importada. |
| **Não tens acesso aos detalhes desta obra.** | O endereço abriu uma obra sem permissão atual. Volta à entidade ou pede confirmação dos seguidores. |

A atualização também acontece quando regressas à janela e periodicamente enquanto está visível. O botão **Atualizar projetos** permite verificar imediatamente.

## Portal de clientes

Esta listagem adicional destina-se à equipa no Visit Manager. O portal de clientes mantém as regras de seguidores: um cliente sem acesso não passa a ver nomes de obras por causa desta alteração.

## Capturas do ensaio

As capturas reais estão na pasta `capturas` do dossier da entrega: ficha com acesso e bloqueio, detalhe partilhado, detalhe por seguidor, ligação direta sem acesso, ficha após retirada, apresentação móvel, ausência de ligação e acesso à entidade retirado. Os nomes e contas são fictícios.

| Exemplo do percurso ensaiado | Captura real |
| --- | --- |
| Entidade com uma obra acessível e outra bloqueada | [Ver captura](capturas/01-entidade-partilha-e-bloqueio.png) |
| Abertura por seguidores do interveniente | [Ver captura](capturas/03-detalhe-por-seguidor.png) |
| Ligação antiga depois de retirar acesso | [Ver captura](capturas/04-ligacao-direta-sem-acesso.png) |
| Projetos continuam identificados, sem detalhes | [Ver captura](capturas/05-entidade-apos-retirar-seguidor.png) |
| Apresentação em ecrã pequeno | [Ver captura](capturas/06-entidade-telemovel.png) |
| Sem Internet, a ficha fica oculta | [Ver captura](capturas/07-sem-ligacao.png) |
| Acesso à entidade retirado | [Ver captura](capturas/08-permissao-entidade-retirada.png) |

No ensaio offline, o Visit apresentou também o texto antigo **Entidade não encontrada**. Com o indicador **Offline**, volta a ligar-te à Internet e abre novamente a entidade; esse texto, por si só, não prova que foi apagada.
