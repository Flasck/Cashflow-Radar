FROM python:3.12-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1

COPY forecast_service/requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY forecast_service/ forecast_service/
COPY contracts/ contracts/

USER 10001:10001

EXPOSE 50051

CMD ["python", "-m", "forecast_service.server"]
