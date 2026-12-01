# Como usar os seguidores da obra

Este guia descreve a versão preparada e testada localmente. Ainda não está publicada na aplicação habitual.

## Dar acesso a uma obra

1. No InvoiceStudio, abre **Projetos**.
2. Abre a obra pretendida.
3. Carrega em **Seguidores**.
4. Em **Âmbito do acompanhamento**, escolhe **Obra — todos os intervenientes autorizados**.
5. Marca as pessoas da equipa que devem acompanhar a obra.
6. Em **Contactos externos**, se surgir a opção inicial, carrega em **Escolher contactos externos individualmente**.
7. Marca cada cliente/contacto que deve poder consultar a obra no portal.
8. Desce até **Guardar seguidores** e carrega. Espera pela mensagem **Seguidores guardados**.

É necessário ser administrador/responsável autorizado a gerir acessos. Um contacto externo precisa de conta ativa no portal. Se aparecer **Sem conta ativa no portal**, trata primeiro do convite na ficha da entidade. Se aparecer **Várias contas associadas**, revê essa associação na ficha do contacto.

**Exemplo:** a Ana e o Bruno pertencem à mesma empresa. Se marcares apenas a Ana, só a Ana fica autorizada para esta obra. A empresa não fica automaticamente partilhada com todos os contactos.

## Dar acesso apenas a um interveniente

1. Na mesma janela, muda o âmbito para **Só [nome da empresa/interveniente]**.
2. Marca as pessoas que devem acompanhar apenas esse interveniente.
3. Carrega em **Guardar seguidores**.

Também podes abrir a ficha do interveniente e escolher **Seguidores deste interveniente**.

Quem já segue a obra aparece marcado e bloqueado com **Acesso pela obra**. Não precisas de o marcar outra vez. Para alterar esse acesso, volta ao âmbito **Obra**. Na lista geral é indicado quem segue apenas intervenientes específicos.

## O que vê o cliente

1. O contacto entra no portal do InvoiceStudio com a sua própria conta.
2. Em **Os teus projetos**, aparecem as obras para as quais foi escolhido como seguidor.
3. Abre a obra para consultar os conteúdos que lhe são destinados.

Ser seguidor não torna públicas propostas em rascunho, custos internos ou documentos de outras entidades. As regras do documento continuam a aplicar-se. Um contacto que não é seguidor não consegue abrir a obra por receber o endereço de outra pessoa.

## A equipa: ligar ao Visit Manager uma vez

Requisitos: contas pessoais ativas nas duas aplicações e uma ligação entre as aplicações já configurada pelo administrador.

1. No Visit Manager, abre **Projetos → Obras que sigo**.
2. Carrega em **Abrir InvoiceStudio e gerar um código**.
3. No InvoiceStudio, confirma que entraste com a tua conta pessoal. Se for pedido, inicia sessão e volta à página da associação.
4. Escolhe a ligação da tua empresa, se houver várias.
5. Carrega em **Gerar código de utilização única** e depois em **Copiar código**.
6. Volta ao Visit Manager, cola em **Código de associação** e carrega em **Ligar a minha conta**.
7. Abre uma obra da lista.

O código dura dez minutos e só pode ser usado uma vez. Se expirar, gera outro. Não o envies a terceiros. Esta associação serve para identificar a tua conta; os acessos continuam a ser escolhidos em **Seguidores**, no InvoiceStudio.

Se seguires a obra, acompanhas os seus intervenientes autorizados. Se seguires apenas um interveniente, a consulta fica limitada a esse âmbito. Um documento que misture informação de vários intervenientes pode ficar oculto até ser corretamente revisto.

O botão **Verificar acessos** atualiza a consulta. Não precisas de receber uma segunda atribuição na carteira comercial do Visit para usar **Obras que sigo**.

## Retirar acesso

1. Abre a obra → **Seguidores**.
2. Seleciona o âmbito que concede o acesso.
3. Desmarca a pessoa e carrega em **Guardar seguidores**.
4. Se estiver indicado **Acesso pela obra**, retira-a no âmbito **Obra**.

As consultas seguintes passam a usar a nova seleção. Se a pessoa continuar a seguir outro âmbito, conserva esse acesso. Não é possível apagar ficheiros que a pessoa já tenha descarregado.

Para desligar a tua associação pessoal entre aplicações, usa **Ligação da minha conta → Desligar a minha conta** no Visit, ou **Desligar a minha conta desta ligação** na página de associação do InvoiceStudio.

## Ver o que está partilhado no Visit Manager

1. Abre a obra no InvoiceStudio.
2. Carrega em **Visit Manager**.
3. Consulta o estado de cada conteúdo: **Disponível**, **Não partilhado**, **Disponível em parte** ou **Precisa de revisão**.
4. Para corrigir uma partilha, escolhe **Partilhar** ou **Rever partilha**.
5. Confirma o título e abre o conteúdo quando necessário.
6. Seleciona todos os contactos cuja informação está presente nesse conteúdo. Só inclui a fase da obra se a quiseres partilhar.
7. Marca a confirmação de revisão e carrega em **Confirmar partilha**.

Esta revisão classifica os conteúdos para a consulta por contactos e ajuda a proteger documentos mistos. Não substitui a escolha de seguidores. A pré-visualização deste painel refere-se aos contactos selecionados; a equipa tem a sua consulta pessoal em **Obras que sigo**.

Se a fase ou um documento mudar, usa **Verificar disponibilidade** e revê o aviso apresentado. **Retirar partilha** não elimina o documento original.

## Resolver um aviso

1. Em Projetos, abre **Dados InvoiceStudio**.
2. Confirma a área de dados e carrega em **Verificar avisos**.
3. Lê o número/nome da proposta, a obra e a explicação.
4. Se falta associar o cliente, usa **Abrir proposta para corrigir**, confirma o cliente em **Identificação**, guarda a proposta e volta a verificar os avisos.
5. Se o documento é apenas de trabalho interno, usa **Manter apenas interno** e **Confirmar decisão**.
6. Num conflito, usa **Comparar e resolver**, lê os valores de ambos os lados, escolhe os dados a conservar e confirma.
7. Para um registo que deixou de existir na origem, usa **Manter no histórico** se pretendes conservá-lo.

Uma decisão registada aparece em **Decisões registadas**. Pode voltar a exigir revisão se os dados mudarem. Se aparecer uma mensagem de alteração noutra janela, recarrega e compara antes de voltar a guardar.

## Capturas dos testes

Todas as imagens abaixo foram obtidas no navegador contra aplicações Docker, com pessoas e obras fictícias. Não representam dados de produção.

- [01-seguidores-interveniente.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/01-seguidores-interveniente.png): acesso limitado e herança da obra.
- [02-seguidores-obra.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/02-seguidores-obra.png): lista geral de seguidores.
- [03-seguidores-telemovel.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/03-seguidores-telemovel.png): disposição num ecrã estreito; o painel permite deslocar até Guardar.
- [04-disponibilidade-visit.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/04-disponibilidade-visit.png): conteúdos e estado de disponibilidade.
- [05-associar-conta.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/05-associar-conta.png): associação pessoal, com o código ocultado na captura.
- [06-visit-completa.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/06-visit-completa.png) e [06-visit-limitada.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/06-visit-limitada.png): diferenças entre obra completa e interveniente.
- [07-portal-ana.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/07-portal-ana.png) e [07-portal-bruno.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/07-portal-bruno.png): duas pessoas da mesma empresa, só uma com acesso.
- [08-acesso-retirado.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/08-acesso-retirado.png): resultado depois da remoção do seguidor.
- [09-aviso-identificado.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/09-aviso-identificado.png), [10-aviso-resolvido.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/10-aviso-resolvido.png) e [11-comparar-aviso.png](/volume2/development/InvoiceStudioClean/outputs/seguidores-partilha-20261201/capturas/11-comparar-aviso.png): leitura e resolução dos avisos.
