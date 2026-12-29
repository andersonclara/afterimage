FROM python:3.12-slim AS discovery
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY search.txt ./
RUN pip install --no-cache-dir -r search.txt
COPY *.py ./
CMD ["python","discover.py","--watch"]

FROM discovery AS model
COPY requirements.txt ./
RUN pip install --no-cache-dir torch==2.7.1 --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir -r requirements.txt
CMD ["python","process.py","--watch"]
