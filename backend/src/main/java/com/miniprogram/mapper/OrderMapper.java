package com.miniprogram.mapper;

import com.miniprogram.entity.Order;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.Map;

/**
 * 订单 Mapper
 */
public interface OrderMapper extends BaseMapper<Order> {

    // 只统计「已付款且未退款」订单：原 SQL 用 status <> 'cancelled'，而真实状态名是
    // closed（无 cancelled），导致 pending_payment/refunded 全被算进日成交额。
    @Select("SELECT COUNT(*) AS cnt, IFNULL(SUM(pay_amount), 0) AS amount " +
            "FROM mp_order WHERE created_at BETWEEN #{start} AND #{end} " +
            "AND status IN ('paid', 'shipped', 'completed')")
    Map<String, Object> sumOrdersBetween(@Param("start") String start, @Param("end") String end);
}
