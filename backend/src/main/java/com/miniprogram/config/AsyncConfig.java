package com.miniprogram.config;

import com.miniprogram.tenant.TenantContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.TaskDecorator;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.ThreadPoolExecutor;

/**
 * 异步任务线程池（公众号导入等长任务）
 */
@Configuration
@EnableAsync
public class AsyncConfig {

    /**
     * 🔴 跨线程透传租户上下文（ThreadLocal 不会自动继承）。
     * 公众号异步导入 + 通知推送等 @Async 任务若不带租户，会全部落到 1 号租户，
     * 造成数据串租户/查不到订单。提交时抓当前租户，执行时 set，结束 clear。
     */
    private final TaskDecorator tenantContextDecorator = task -> {
        Long tenantId = TenantContext.getTenantIdOrNull();
        return () -> {
            try {
                if (tenantId != null) {
                    TenantContext.setTenantId(tenantId);
                }
                task.run();
            } finally {
                TenantContext.clear();
            }
        };
    };

    /**
     * 无参 {@code @Async} 默认线程池：Spring 会按 bean 名 taskExecutor 自动采用，
     * 避免退回无上限的 SimpleAsyncTaskExecutor。埋点/同步类任务，同样透传租户。
     */
    @Bean("taskExecutor")
    public ThreadPoolTaskExecutor taskExecutor() {
        ThreadPoolTaskExecutor ex = new ThreadPoolTaskExecutor();
        ex.setCorePoolSize(2);
        ex.setMaxPoolSize(8);
        ex.setQueueCapacity(500);
        ex.setKeepAliveSeconds(60);
        ex.setThreadNamePrefix("async-");
        ex.setTaskDecorator(tenantContextDecorator);
        ex.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
        ex.initialize();
        return ex;
    }

    @Bean("importExecutor")
    public ThreadPoolTaskExecutor importExecutor() {
        ThreadPoolTaskExecutor ex = new ThreadPoolTaskExecutor();
        ex.setCorePoolSize(1);
        ex.setMaxPoolSize(1);
        ex.setQueueCapacity(5);
        ex.setThreadNamePrefix("import-");
        ex.setTaskDecorator(tenantContextDecorator);
        ex.setRejectedExecutionHandler(new ThreadPoolExecutor.AbortPolicy());
        ex.initialize();
        return ex;
    }

    /**
     * 通知推送线程池。
     * <p>企微 / 服务号推送都是外部 HTTP，耗时不可控且不该阻塞主流程。
     * <p>⚠️ 不指定 executor 时 {@code @Async} 会退回 {@code SimpleAsyncTaskExecutor} ——
     * 它<b>每次调用新建一个线程且无上限</b>，通知风暴（批量发货 + 群发）会直接打爆内存。
     * <p>拒绝策略用 {@code CallerRunsPolicy}：队列满时由调用线程执行，宁可慢也不丢通知，
     * 也不像 {@code AbortPolicy} 那样静默抛异常让通知消失。
     */
    @Bean("noticeExecutor")
    public ThreadPoolTaskExecutor noticeExecutor() {
        ThreadPoolTaskExecutor ex = new ThreadPoolTaskExecutor();
        ex.setCorePoolSize(2);
        ex.setMaxPoolSize(4);
        // 队列 200 足够吸收短时突发；配合 CallerRunsPolicy 兜底
        ex.setQueueCapacity(200);
        ex.setKeepAliveSeconds(60);
        ex.setThreadNamePrefix("notice-");
        ex.setTaskDecorator(tenantContextDecorator);
        ex.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
        ex.initialize();
        return ex;
    }
}
