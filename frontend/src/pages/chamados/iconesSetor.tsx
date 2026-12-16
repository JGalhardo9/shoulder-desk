import {
  IconBuilding,
  IconChartBar,
  IconCloud,
  IconCode,
  IconDatabase,
  IconHeadset,
  IconNetwork,
  IconPrinter,
  IconShieldCheck,
  IconWifi,
  IconWorldWww,
  IconUsersGroup,
  IconBuildingStore,
  IconCash,
  IconDeviceDesktop,
  IconHierarchy2,
  IconReceipt,
  IconScale,
  IconShirt,
  IconShoppingCart,
  IconSpeakerphone,
  IconTool,
  IconTruck,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";

/** Ícones que um setor ou uma equipe pode ter (o nome é o que fica gravado no cadastro). */
export const ICONES_SETOR: Record<string, { icone: Icon; rotulo: string }> = {
  computador: { icone: IconDeviceDesktop, rotulo: "Computador" },
  recibo: { icone: IconReceipt, rotulo: "Recibo" },
  pessoas: { icone: IconUsers, rotulo: "Pessoas" },
  dinheiro: { icone: IconCash, rotulo: "Dinheiro" },
  caminhao: { icone: IconTruck, rotulo: "Caminhão" },
  loja: { icone: IconBuildingStore, rotulo: "Loja" },
  megafone: { icone: IconSpeakerphone, rotulo: "Megafone" },
  predio: { icone: IconBuilding, rotulo: "Prédio" },
  balanca: { icone: IconScale, rotulo: "Balança" },
  ferramenta: { icone: IconTool, rotulo: "Ferramenta" },
  camisa: { icone: IconShirt, rotulo: "Camisa" },
  carrinho: { icone: IconShoppingCart, rotulo: "Carrinho" },
  codigo: { icone: IconCode, rotulo: "Código" },
  dados: { icone: IconDatabase, rotulo: "Dados" },
  rede: { icone: IconNetwork, rotulo: "Rede" },
  wifi: { icone: IconWifi, rotulo: "Wi-Fi" },
  atendimento: { icone: IconHeadset, rotulo: "Atendimento" },
  digital: { icone: IconWorldWww, rotulo: "Digital" },
  grafico: { icone: IconChartBar, rotulo: "Gráfico" },
  escudo: { icone: IconShieldCheck, rotulo: "Escudo" },
  nuvem: { icone: IconCloud, rotulo: "Nuvem" },
  impressora: { icone: IconPrinter, rotulo: "Impressora" },
};

/** Imagem de uma equipe (sem ícone escolhido: um grupo de pessoas). */
export function IconeEquipe({
  nome,
  size = 18,
  className,
}: {
  nome: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const Componente = (nome && ICONES_SETOR[nome]?.icone) || IconUsersGroup;
  return <Componente size={size} className={className} />;
}

export function IconeSetor({
  nome,
  size = 22,
  className,
}: {
  nome: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const Componente = (nome && ICONES_SETOR[nome]?.icone) || IconHierarchy2;
  return <Componente size={size} className={className} />;
}
