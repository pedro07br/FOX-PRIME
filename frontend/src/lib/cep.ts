export interface EnderecoViaCep {
  logradouro: string;
  bairro: string;
  localidade: string;
  uf: string;
}

/**
 * Busca endereço a partir de um CEP usando a ViaCEP (serviço público,
 * gratuito, sem chave de API — https://viacep.com.br). Só chama a API
 * quando o CEP tem os 8 dígitos completos; retorna `null` se o CEP não
 * tiver 8 dígitos, não existir (ViaCEP responde `{ erro: true }`), ou a
 * requisição falhar por qualquer motivo (rede fora do ar, etc.) — nesses
 * casos o formulário simplesmente continua liberado pro preenchimento
 * manual, sem travar ninguém.
 */
export async function buscarEnderecoPorCep(cep: string): Promise<EnderecoViaCep | null> {
  const digitos = cep.replace(/\D/g, '');
  if (digitos.length !== 8) return null;

  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${digitos}/json/`);
    if (!resposta.ok) return null;

    const dados = await resposta.json();
    if (dados.erro) return null;

    return {
      logradouro: dados.logradouro ?? '',
      bairro: dados.bairro ?? '',
      localidade: dados.localidade ?? '',
      uf: dados.uf ?? '',
    };
  } catch {
    return null;
  }
}
