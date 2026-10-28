/**
 * 测试壳测试入口：汇总真实入口的正向与反向用例，由统一测试运行器一次执行；
 * 服务用例启动真实测试壳进程，隔离用例不启动服务、只核对守卫与生成器拒绝规则。
 */

import './shell-server.test.mjs';
import './shell-isolation.test.mjs';
