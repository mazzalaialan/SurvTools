# trixie (osmium 1.18): el 1.15 de bookworm se caía (segfault) al leer varias fronteras de provincias y regiones en `extract`.
# osmium en un contenedor: no hace falta instalarlo en el sistema (ver README.md).
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends osmium-tool && rm -rf /var/lib/apt/lists/*
ENTRYPOINT ["osmium"]
