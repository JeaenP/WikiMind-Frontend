import {
  Component,
  ChangeDetectionStrategy,
  ViewChild,
  ElementRef,
  ChangeDetectorRef,
} from '@angular/core';
import { DbpediaService } from '../../services/dbpedia.service';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  debounceTime,
  Subject,
  switchMap,
  filter,
  tap,
} from 'rxjs';
import { Network } from 'vis-network/standalone';

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './home-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePageComponent {
  textoBusqueda = '';
  recursos: any[] = [];
  educativas: any[] = [];
  todasLasPropiedades: any[] = [];
  uriSeleccionado = '';
  cargando = false;
  error = '';
  resumenHtml = '';
  imagenRecurso: string | null = null;
  mostrarSoloEducativas = true;

  @ViewChild('graphContainer', { static: false }) graphContainer!: ElementRef;
  network: Network | null = null;
  grafo: { nodes: any[]; links: any[] } = { nodes: [], links: [] };

  private textoBusqueda$ = new Subject<string>();

  constructor(
    private dbpediaService: DbpediaService,
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {
    // Buscador reactivo
    this.textoBusqueda$
      .pipe(
        debounceTime(250),
        filter((texto) => texto.trim().length > 0),
        tap(() => {
          this.error = '';
          this.cargando = true;
          this.cdr.detectChanges();
        }),
        switchMap((texto) =>
          this.dbpediaService.buscarRecursos(texto.trim())
        )
      )
      .subscribe({
        next: (res: any) => {
          this.recursos = res.results.bindings;
          this.cargando = false;
          this.cdr.detectChanges();
        },
        error: () => {
          this.recursos = [];
          this.cargando = false;
          this.error = 'Error al buscar recursos';
          this.cdr.detectChanges();
        },
      });
  }

alternarPropiedades() {
  this.mostrarSoloEducativas = !this.mostrarSoloEducativas;

  const propiedades = this.mostrarSoloEducativas
    ? this.todasLasPropiedades.filter(p =>
        this.educativas.some(e => e.propiedad === p.propiedad)
      )
    : this.todasLasPropiedades;

  this.grafo = this.convertirPropiedadesAGrafo(this.uriSeleccionado, this.textoBusqueda, propiedades);
  this.renderizarGrafo();
}

  buscar(texto: string) {
    this.cargando = false;
    this.textoBusqueda$.next(texto);
  }

  seleccionar(uri: string, label: string) {
    this.textoBusqueda = label;
    this.recursos = [];
    this.educativas = [];
    this.uriSeleccionado = uri;
    this.error = '';
    this.resumenHtml = '';
    this.cargando = true;
    this.cdr.detectChanges();
    

    this.dbpediaService.obtenerPropiedades(uri).subscribe({
      next: (res: any) => {
        const props: any[] = [];

        for (const b of res.results.bindings) {
          const propiedad = b.prop.value;
          const propiedadLabel = b.propLabel?.value || '';
          const valor = b.value.value;
          const valorLabel = b.valueLabel?.value || '';

          // ✅ Capturar la imagen (propiedad P18)
          if (propiedad.endsWith('/P18')) {
            this.imagenRecurso = valor;
          }

          props.push({ propiedad, propiedadLabel, valor, valorLabel });
        }

        this.todasLasPropiedades = props;
        this.grafo = this.convertirPropiedadesAGrafo(uri, label, props);
        this.renderizarGrafo();

        this.http
          .post('http://localhost:5000/filtrar-propiedades', {
            propiedades: JSON.stringify(props),
          })
          .subscribe({
            next: (res: any) => {
              const educativasURIs = res.propiedades || [];

              this.educativas = educativasURIs.map((uri: string) => {
                const propiedad = props.find((p: any) => p.propiedad === uri);
                return {
                  propiedad: uri,
                  label: propiedad?.propiedadLabel || this.obtenerIdDesdeUri(uri)  // fallback si no encuentra label
                };
              });

              const listaURIs = this.educativas.map(
                (p: any) => p.propiedad
              );

              this.http
                .post<any>('http://localhost:5000/resumen_con_estilo', {
                  formato: 'markdown',
                  label: label,
                  uri: uri,
                  propiedades: listaURIs,
                })
                .subscribe({
                  next: (res) => {
                    this.resumenHtml = this.parsearResumen(res.resumen);
                    this.cdr.detectChanges();
                  },
                  error: (err) => {
                    console.error('❌ Error al generar resumen:', err);
                    this.resumenHtml = '';
                    this.cdr.detectChanges();
                  },
                });

              this.cargando = false;
              this.cdr.detectChanges();
            },
            error: (err) => {
              console.error(
                '❌ Error al obtener propiedades educativas:',
                err
              );
              this.educativas = [];
              this.resumenHtml = '';
              this.cargando = false;
              this.error = 'Error al obtener propiedades educativas';
              this.cdr.detectChanges();
            },
          });
      },
      error: () => {
        this.todasLasPropiedades = [];
        this.educativas = [];
        this.resumenHtml = '';
        this.cargando = false;
        this.error = 'Error al obtener propiedades del recurso';
        this.cdr.detectChanges();
      },
    });
  }

  convertirPropiedadesAGrafo(
  uri: string,
  label: string,
  propiedades: any[]
): { nodes: any[]; links: any[] } {
  const grafo: {
    nodes: { id: string; label?: string; shape?: string; image?: string }[];
    links: { source: string; target: string; label: string }[];
  } = {
    nodes: [{ id: uri, label }],
    links: [],
  };

  const vistos = new Set<string>();
  vistos.add(uri);

  for (const p of propiedades) {
    const propLabel = p.propiedadLabel || this.extraerNombrePropiedad(p.propiedad);
    const valorLabel = p.valorLabel || p.valor;
    const valorId = p.valor;

    // Detectar si es imagen
    const esImagen = /\.(jpg|jpeg|png|gif|svg)$/i.test(valorId);

    if (valorId && !vistos.has(valorId)) {
      if (esImagen) {
        grafo.nodes.push({
          id: valorId,
          image: valorId,
          shape: 'image',
        });
      } else {
        grafo.nodes.push({
          id: valorId,
          label: valorLabel,
        });
      }

      vistos.add(valorId);
    }

    grafo.links.push({
      source: uri,
      target: valorId,
      label: propLabel,
    });
  }

  return grafo;
}

  renderizarGrafo() {
    if (!this.graphContainer) return;
    const container = this.graphContainer.nativeElement;

    const data = {
      nodes: this.grafo.nodes.map((n) => ({
  id: n.id,
  label: n.label,
  image: n.image,
  shape: n.shape || 'dot',
})),
      edges: this.grafo.links.map((e) => ({
        from: e.source,
        to: e.target,
        label: e.label,
      })),
    };

    const options = {
      nodes: {
        shape: 'dot',
        size: 14,
        font: { size: 14 },
        color: { background: '#61dafb' },
      },
      edges: {
        arrows: 'to',
        font: { align: 'middle' },
        color: '#ccc',
      },
      physics: { stabilization: true },
    };

    this.network = new Network(container, data, options);
  }

  extraerNombrePropiedad(uri: string): string {
    return uri?.split(/[\/#]/).pop() || uri;
  }

  parsearResumen(textoMarkdown: string): string {
    return textoMarkdown
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(
        /\[(.*?)\]\((.*?)\)/g,
        '<a href="$2" class="text-blue-600 underline" target="_blank">$1</a>'
      )
      .replace(/\n/g, '<br>');
  }

  obtenerIdDesdeUri(uri: string): string {
    const partes = uri.split('/');
    return partes[partes.length - 1];
  }
}
