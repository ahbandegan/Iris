package ir.amirhesambandegan.sdk.network

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import ir.amirhesambandegan.sdk.model.RegisterDeviceRequest
import ir.amirhesambandegan.sdk.model.RegisterDeviceResponse
import ir.amirhesambandegan.sdk.model.TopicSubscriptionRequest
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.json.Json

class IrisRestApi(engine: HttpClientEngine? = null) {
    @OptIn(ExperimentalSerializationApi::class)
    private val jsonConfig = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    private val client = if (engine != null) {
        HttpClient(engine) {
            configureClient()
        }
    } else {
        HttpClient {
            configureClient()
        }
    }

    private fun io.ktor.client.HttpClientConfig<*>.configureClient() {
        expectSuccess = true
        install(ContentNegotiation) {
            json(jsonConfig)
        }
        install(HttpTimeout) {
            connectTimeoutMillis = 15_000
            requestTimeoutMillis = 30_000
            socketTimeoutMillis = 30_000
        }
    }

    suspend fun registerDevice(
        restApiUrl: String,
        request: RegisterDeviceRequest
    ): RegisterDeviceResponse = client.post("$restApiUrl/devices/register") {
        contentType(ContentType.Application.Json)
        setBody(request)
    }.body()

    suspend fun subscribeTopics(restApiUrl: String, token: String, topics: List<String>) {
        client.post("$restApiUrl/topics/subscribe") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(TopicSubscriptionRequest(topics))
        }
    }

    suspend fun unsubscribeTopics(restApiUrl: String, token: String, topics: List<String>) {
        client.post("$restApiUrl/topics/unsubscribe") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(TopicSubscriptionRequest(topics))
        }
    }

    fun close() {
        client.close()
    }
}