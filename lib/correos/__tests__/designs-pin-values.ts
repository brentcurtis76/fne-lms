// Generated from lib/correos/designs.ts at commit 88a19976b (release 8) for designs-pin.test.ts; never regenerate it to
// make that test pass. Invented addresses only.
export const DESIGNS_PIN = {
  "optionSets": {
    "with-pictures": {
      "baseUrl": "https://correo.example.test/sitio//",
      "pictures": {
        "header": "https://correo.example.test/p/cabecera.png",
        "items": [
          "https://correo.example.test/p/uno.png",
          "https://correo.example.test/p/dos.png",
          "https://correo.example.test/p/tres.png"
        ]
      }
    },
    "no-items": {
      "baseUrl": "https://correo.example.test",
      "pictures": {
        "header": "https://correo.example.test/p/cabecera.png",
        "items": []
      }
    }
  },
  "keys": [
    "boletin",
    "invitacion",
    "comunicado",
    "en-blanco"
  ],
  "find": {
    "boletin": "boletin",
    "unknown": null,
    "nonString": null
  },
  "designs": [
    {
      "key": "boletin",
      "name": "Boletín",
      "description": "Una imagen de cabecera, una introducción y tres noticias con imagen, para un resumen de novedades.",
      "hasPictures": true,
      "builds": {
        "with-pictures": {
          "subject": "",
          "previewLine": "",
          "blocks": [
            {
              "kind": "header-picture",
              "url": "https://correo.example.test/p/cabecera.png",
              "description": "Imagen de muestra: formas grises sobre un fondo claro."
            },
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "heading",
                    "level": 2,
                    "content": [
                      {
                        "type": "text",
                        "text": "Título del boletín"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí una introducción breve: qué trae este número y por qué vale la pena leerlo."
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "columns",
              "left": {
                "picture": {
                  "url": "https://correo.example.test/p/uno.png",
                  "description": "Imagen de muestra de la noticia: formas grises."
                }
              },
              "right": {
                "text": {
                  "format": "rich",
                  "version": 1,
                  "nodes": [
                    {
                      "type": "heading",
                      "level": 3,
                      "content": [
                        {
                          "type": "text",
                          "text": "Título de la noticia"
                        }
                      ]
                    },
                    {
                      "type": "paragraph",
                      "content": [
                        {
                          "type": "text",
                          "text": "Escribe aquí el texto de tu noticia."
                        }
                      ]
                    }
                  ]
                }
              }
            },
            {
              "kind": "divider"
            },
            {
              "kind": "columns",
              "left": {
                "picture": {
                  "url": "https://correo.example.test/p/dos.png",
                  "description": "Imagen de muestra de la noticia: formas grises."
                }
              },
              "right": {
                "text": {
                  "format": "rich",
                  "version": 1,
                  "nodes": [
                    {
                      "type": "heading",
                      "level": 3,
                      "content": [
                        {
                          "type": "text",
                          "text": "Título de la noticia"
                        }
                      ]
                    },
                    {
                      "type": "paragraph",
                      "content": [
                        {
                          "type": "text",
                          "text": "Escribe aquí el texto de tu noticia."
                        }
                      ]
                    }
                  ]
                }
              }
            },
            {
              "kind": "divider"
            },
            {
              "kind": "columns",
              "left": {
                "picture": {
                  "url": "https://correo.example.test/p/tres.png",
                  "description": "Imagen de muestra de la noticia: formas grises."
                }
              },
              "right": {
                "text": {
                  "format": "rich",
                  "version": 1,
                  "nodes": [
                    {
                      "type": "heading",
                      "level": 3,
                      "content": [
                        {
                          "type": "text",
                          "text": "Título de la noticia"
                        }
                      ]
                    },
                    {
                      "type": "paragraph",
                      "content": [
                        {
                          "type": "text",
                          "text": "Escribe aquí el texto de tu noticia."
                        }
                      ]
                    }
                  ]
                }
              }
            },
            {
              "kind": "button",
              "label": "Ver más novedades",
              "link": "https://correo.example.test/sitio/"
            }
          ]
        },
        "no-items": {
          "subject": "",
          "previewLine": "",
          "blocks": [
            {
              "kind": "header-picture",
              "url": "https://correo.example.test/p/cabecera.png",
              "description": "Imagen de muestra: formas grises sobre un fondo claro."
            },
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "heading",
                    "level": 2,
                    "content": [
                      {
                        "type": "text",
                        "text": "Título del boletín"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí una introducción breve: qué trae este número y por qué vale la pena leerlo."
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "columns",
              "left": {
                "picture": {
                  "url": "https://correo.example.test/p/cabecera.png",
                  "description": "Imagen de muestra de la noticia: formas grises."
                }
              },
              "right": {
                "text": {
                  "format": "rich",
                  "version": 1,
                  "nodes": [
                    {
                      "type": "heading",
                      "level": 3,
                      "content": [
                        {
                          "type": "text",
                          "text": "Título de la noticia"
                        }
                      ]
                    },
                    {
                      "type": "paragraph",
                      "content": [
                        {
                          "type": "text",
                          "text": "Escribe aquí el texto de tu noticia."
                        }
                      ]
                    }
                  ]
                }
              }
            },
            {
              "kind": "divider"
            },
            {
              "kind": "columns",
              "left": {
                "picture": {
                  "url": "https://correo.example.test/p/cabecera.png",
                  "description": "Imagen de muestra de la noticia: formas grises."
                }
              },
              "right": {
                "text": {
                  "format": "rich",
                  "version": 1,
                  "nodes": [
                    {
                      "type": "heading",
                      "level": 3,
                      "content": [
                        {
                          "type": "text",
                          "text": "Título de la noticia"
                        }
                      ]
                    },
                    {
                      "type": "paragraph",
                      "content": [
                        {
                          "type": "text",
                          "text": "Escribe aquí el texto de tu noticia."
                        }
                      ]
                    }
                  ]
                }
              }
            },
            {
              "kind": "divider"
            },
            {
              "kind": "columns",
              "left": {
                "picture": {
                  "url": "https://correo.example.test/p/cabecera.png",
                  "description": "Imagen de muestra de la noticia: formas grises."
                }
              },
              "right": {
                "text": {
                  "format": "rich",
                  "version": 1,
                  "nodes": [
                    {
                      "type": "heading",
                      "level": 3,
                      "content": [
                        {
                          "type": "text",
                          "text": "Título de la noticia"
                        }
                      ]
                    },
                    {
                      "type": "paragraph",
                      "content": [
                        {
                          "type": "text",
                          "text": "Escribe aquí el texto de tu noticia."
                        }
                      ]
                    }
                  ]
                }
              }
            },
            {
              "kind": "button",
              "label": "Ver más novedades",
              "link": "https://correo.example.test/"
            }
          ]
        }
      }
    },
    {
      "key": "invitacion",
      "name": "Invitación",
      "description": "Un evento con la fecha y el lugar en un recuadro destacado, y un botón.",
      "hasPictures": false,
      "builds": {
        "with-pictures": {
          "subject": "",
          "previewLine": "",
          "blocks": [
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "heading",
                    "level": 2,
                    "content": [
                      {
                        "type": "text",
                        "text": "Nombre del evento"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí una invitación breve: de qué se trata, a quién está dirigido y por qué vale la pena asistir."
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "highlight",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Fecha:",
                        "bold": true
                      },
                      {
                        "type": "text",
                        "text": " día, mes y hora"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Lugar:",
                        "bold": true
                      },
                      {
                        "type": "text",
                        "text": " dirección del evento"
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "button",
              "label": "Más información",
              "link": "https://correo.example.test/sitio/"
            }
          ]
        },
        "no-items": {
          "subject": "",
          "previewLine": "",
          "blocks": [
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "heading",
                    "level": 2,
                    "content": [
                      {
                        "type": "text",
                        "text": "Nombre del evento"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí una invitación breve: de qué se trata, a quién está dirigido y por qué vale la pena asistir."
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "highlight",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Fecha:",
                        "bold": true
                      },
                      {
                        "type": "text",
                        "text": " día, mes y hora"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Lugar:",
                        "bold": true
                      },
                      {
                        "type": "text",
                        "text": " dirección del evento"
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "button",
              "label": "Más información",
              "link": "https://correo.example.test/"
            }
          ]
        }
      }
    },
    {
      "key": "comunicado",
      "name": "Comunicado",
      "description": "Un título y algunos párrafos de texto, sin imágenes, para un aviso o un mensaje formal.",
      "hasPictures": false,
      "builds": {
        "with-pictures": {
          "subject": "",
          "previewLine": "",
          "blocks": [
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "heading",
                    "level": 2,
                    "content": [
                      {
                        "type": "text",
                        "text": "Título del comunicado"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí el mensaje principal en pocas líneas."
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Agrega en este párrafo los detalles que quien lee necesita conocer: qué cambia, desde cuándo y qué debe hacer."
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Si hace falta, usa un párrafo más para las preguntas frecuentes o para dónde pedir ayuda."
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "divider"
            },
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí un saludo de cierre."
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Nombre y cargo de quien firma",
                        "bold": true
                      }
                    ]
                  }
                ]
              }
            }
          ]
        },
        "no-items": {
          "subject": "",
          "previewLine": "",
          "blocks": [
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "heading",
                    "level": 2,
                    "content": [
                      {
                        "type": "text",
                        "text": "Título del comunicado"
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí el mensaje principal en pocas líneas."
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Agrega en este párrafo los detalles que quien lee necesita conocer: qué cambia, desde cuándo y qué debe hacer."
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Si hace falta, usa un párrafo más para las preguntas frecuentes o para dónde pedir ayuda."
                      }
                    ]
                  }
                ]
              }
            },
            {
              "kind": "divider"
            },
            {
              "kind": "text",
              "body": {
                "format": "rich",
                "version": 1,
                "nodes": [
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Escribe aquí un saludo de cierre."
                      }
                    ]
                  },
                  {
                    "type": "paragraph",
                    "content": [
                      {
                        "type": "text",
                        "text": "Nombre y cargo de quien firma",
                        "bold": true
                      }
                    ]
                  }
                ]
              }
            }
          ]
        }
      }
    },
    {
      "key": "en-blanco",
      "name": "En blanco",
      "description": "Un correo vacío para armarlo bloque por bloque.",
      "hasPictures": false,
      "builds": {
        "with-pictures": {
          "subject": "",
          "previewLine": "",
          "blocks": []
        },
        "no-items": {
          "subject": "",
          "previewLine": "",
          "blocks": []
        }
      }
    }
  ]
};
