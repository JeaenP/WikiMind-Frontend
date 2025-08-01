import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class DbpediaService {

  constructor(private http: HttpClient) {}

  buscarRecursos(query: string) {
  const endpoint = 'https://query.wikidata.org/sparql';
  const consulta = `
    SELECT DISTINCT ?recurso ?label WHERE {
      ?recurso rdfs:label ?label .
      FILTER(LANG(?label) = "es")
      FILTER(CONTAINS(LCASE(?label), LCASE("${query}")))

      SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
    }
    LIMIT 10
  `;

  const params = {
    query: consulta,
    format: 'json'
  };

  return this.http.get(endpoint, { params });
}

  obtenerPropiedades(uri: string) {
  const endpoint = 'https://query.wikidata.org/sparql';
  const consulta = `
    SELECT ?prop ?propLabel ?value ?valueLabel WHERE {
  <${uri}> ?p ?value .
  ?property wikibase:directClaim ?p .
  BIND(IRI(REPLACE(STR(?property), "http://www.wikidata.org/entity/", "http://www.wikidata.org/prop/direct/")) AS ?prop)

  SERVICE wikibase:label {
    bd:serviceParam wikibase:language "es,en" .
    ?property rdfs:label ?propLabel .
    ?value rdfs:label ?valueLabel .
  }
}
LIMIT 100
  `;

  const params = {
    query: consulta,
    format: 'json'
  };

  return this.http.get(endpoint, { params });
}


generarResumen(estilo: string, etiqueta: string, uri: string, propiedades: string[]): Observable<any> {
  return this.http.post<any>('http://localhost:5000/resumen_con_estilo', {
    label: etiqueta,
    uri,
    propiedades
  });
}
}
