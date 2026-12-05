# GeoPulse Week 4 (Phase 2A): Containerized Apache Airflow Runtime
# Architecture:
#   - Airflow 2.11.2 (Python 3.12, Debian Bookworm) base for scheduling & DAG parsing only
#   - Eclipse Temurin OpenJDK 11 JRE for PySpark 3.5.9
#   - Isolated Spark virtualenv (/opt/geopulse/venvs/spark): PySpark 3.5.9 + H3 4.5.1 + psutil
#   - Isolated dbt virtualenv (/opt/geopulse/venvs/dbt): dbt-core 1.12.7 + dbt-snowflake 1.12.5
#
# Security:
#   - Zero secrets, .env files, or profiles.yml are copied or baked into image layers.

FROM eclipse-temurin:11-jre AS java11

FROM apache/airflow:2.11.2-python3.12

LABEL org.opencontainers.image.title="geopulse-airflow" \
      org.opencontainers.image.description="GeoPulse Week 4 Airflow container with isolated PySpark (Java 11 + H3 + psutil) and dbt-snowflake venvs"

USER root

# Provide Linux OpenJDK 11 JRE matching the validated Phase 1B Java 11 runtime
COPY --from=java11 /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="/opt/java/openjdk/bin:${PATH}"

# Prepare non-secret mount points owned by the non-root airflow runtime user
RUN mkdir -p \
        /opt/geopulse/venvs \
        /opt/geopulse/src \
        /opt/geopulse/dbt \
        /opt/geopulse/dbt_profiles \
        /opt/geopulse/data/raw \
        /opt/geopulse/data/reference \
        /opt/geopulse/data/processed/store_catchment_memberships \
        /opt/geopulse/data/processed/week4_h3_spark \
    && chown -R airflow:root /opt/geopulse \
    && chmod -R g+rwX /opt/geopulse

USER airflow
WORKDIR /opt/geopulse

# Isolated Python 3.12 environment for PySpark H3 tasks (never pollute Airflow base Python)
RUN python -m venv /opt/geopulse/venvs/spark \
    && /opt/geopulse/venvs/spark/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/geopulse/venvs/spark/bin/pip install --no-cache-dir \
        pyspark==3.5.9 \
        h3==4.5.1 \
        psutil==7.0.0

# Isolated Python 3.12 environment for dbt Snowflake tasks
# Rationale: Matches dbt/geopulse_analytics/README.md (dbt-core 1.12.7 + dbt-snowflake 1.12.5)
# and official dbt minor-version pairing without touching Windows venv/ (dbt-snowflake 1.8.4).
RUN python -m venv /opt/geopulse/venvs/dbt \
    && /opt/geopulse/venvs/dbt/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/geopulse/venvs/dbt/bin/pip install --no-cache-dir \
        dbt-core==1.12.7 \
        dbt-snowflake==1.12.5

ENV GEOPULSE_PROJECT_ROOT=/opt/geopulse \
    GEOPULSE_SPARK_PYTHON=/opt/geopulse/venvs/spark/bin/python \
    GEOPULSE_DBT_BIN=/opt/geopulse/venvs/dbt/bin/dbt \
    PYTHONPATH=/opt/geopulse
